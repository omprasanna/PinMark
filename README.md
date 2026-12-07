# PinMark — No-Account Visual Feedback & Bug Reporter

**PinMark** is a 100% client-side, zero-account, open-source Manifest V3 browser extension for **Microsoft Edge**, **Firefox**, and **Chrome/Brave/Arc**. Capture full scrolling pages, visible viewports, or selected regions, annotate bugs with numbered pins and blur redactions, and export ready-to-share **PNG**, **PDF**, **Markdown**, or **portable Session JSON** reports — without sending a single byte to any external server.

---

## Download & Install

### Method 1: GitHub Releases (Recommended)
Download the latest pre-built package directly from [**GitHub Releases**](https://github.com/omprasanna/PinMark/releases/latest):

#### Microsoft Edge / Google Chrome / Brave / Arc
1. Download `pinmark-chromium-v*.zip` from the [latest GitHub Release](https://github.com/omprasanna/PinMark/releases/latest).
2. Extract the `.zip` archive to a folder on your computer.
3. Open `edge://extensions` (or `chrome://extensions`).
4. Toggle **Developer mode** ON.
5. Click **Load unpacked** and select the extracted folder.

#### Mozilla Firefox
1. Download `pinmark-firefox-v*.zip` from the [latest GitHub Release](https://github.com/omprasanna/PinMark/releases/latest).
2. Extract the `.zip` archive (or load the `.zip` file directly).
3. Open `about:debugging#/runtime/this-firefox`.
4. Click **Load Temporary Add-on...** and select `manifest.json` from the extracted folder (or the `.zip` file).

---

### Method 2: Microsoft Edge Add-ons
1. Open the [**PinMark — Microsoft Edge Add-ons listing**](https://microsoftedge.microsoft.com/addons/detail/pinmark-%E2%80%94-visual-feedback/ihgabbkapjmcaegpgmabjgcahgikapdg).
2. Click **Get**, then click **Add extension** to install automatically.

---

### Method 3: Firefox Add-ons *(on review)*
1. Visit the [**PinMark — Firefox Add-ons (AMO) listing**](https://addons.mozilla.org/en-US/firefox/addon/pinmark-visual-feedback-bug-re/) *(currently **on review**)*.
2. Once Mozilla completes the review, click **Add to Firefox** to install with automatic updates. In the meantime, install via **Method 1 (GitHub Releases)** above.

---

## Features

- **Flexible Capture Engine:**
  - **Capture Full Page (`Alt+Shift+F`):** Smooth scroll-and-stitch capture that automatically neutralizes duplicated `position: fixed` and `position: sticky` headers/widgets, throttles captures safely (`>=550ms` interval), caps physical height at `15,000px` to prevent HiDPI canvas crashes, crops the final partial slice accurately, and restores original styles/scroll position immediately.
  - **Capture Visible Area (`Alt+Shift+V`):** Instant viewport screenshot.
  - **Capture Selected Region:** Drag-to-select crosshair overlay with live pixel dimensions (`Esc` to cancel).
  - **Delayed Capture Timer (`Now` / `3s` / `5s`):** Captures hover states, tooltips, and open dropdown menus cleanly.
  - **Open / Paste Any Image:** Drag-and-drop or press `Ctrl+V` in PinMark Studio to annotate mobile or desktop screenshots.
- **Automatic Technical Metadata & DOM Checks:**
  - Captures Page Title, Full URL, Viewport Size, Screen Resolution, Device Pixel Ratio, Estimated Zoom, Browser/OS version, ISO + local timestamp, Timezone, broken `<img>` count, and `<meta name="viewport">` tag.
  - Every field can be individually unchecked, edited, or scrubbed (including one-click **Strip Query** on URLs) before exporting.
- **Non-Destructive Vector Annotation Studio:**
  - Tools: **Select & Move (`V`)**, **Pinned Comment (`P`)**, **Arrow (`A`)**, **Rectangle (`R`)**, **Freehand Pen (`D`)**, **Blur / Redact (`B`)**, and **Text Label (`T`)**.
  - Full editing: 8-point resize handles on rectangles/blurs, draggable arrow endpoints, double-click inline text editing, **Undo / Redo (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`)**, color swatches, stroke sizes (`S`/`M`/`L`), zoom controls (`Fit`, `100%`, `+/-`), and Dark/Light theme.
  - Interactive linked **Issues & Metadata Sidebar** with severity badges (`Critical`, `Major`, `Minor`, `Suggestion`) and bidirectional pin focus & pulse highlighting.
- **100% Local Export Engine:**
  - **Copy Annotated PNG** directly to clipboard (`Ctrl+V` into GitHub, Jira, Slack, Discord).
  - **Download Annotated PNG** at full resolution (with irreversible blur redactions).
  - **Export PDF Bug Report** via locally bundled `jspdf` (cover metadata table, severity-badged issue list with toggleable cropped pin thumbnails, and auto-paginated annotated screenshot).
  - **Export Markdown** (one-click Copy to Clipboard + `.md` download ready for GitHub/Linear/Jira/Notion).
  - **Export / Import Portable Session JSON** (self-contained `.json` with embedded screenshot so teammates can reopen it on any machine).
- **Privacy & Minimal Permissions:**
  - Zero accounts, zero backend, zero telemetry, zero `<all_urls>` host permissions (`activeTab`, `scripting`, `storage` only).
  - Offline history stored locally in IndexedDB with storage usage meter, single-delete, and **Clear All**.

---

## Development Setup

### Prerequisites
- Node.js 20+ (tested on Node 22 / 24) and npm 10+

### Commands
```bash
# Install dependencies
npm install

# Run unit tests (Vitest)
npm test

# Typecheck + build both Chromium (Edge/Chrome) and Firefox MV3 bundles
npm run build

# Build & generate release ZIPs (Edge/Chromium, Firefox AMO, and AMO Source archive)
npm run package
```

Build outputs:
- `dist/chromium/` — Ready to load unpacked in **Microsoft Edge**, **Google Chrome**, **Brave**, or **Arc**
- `dist/firefox/` — Ready to load in **Mozilla Firefox** (with Gecko ID & `data_collection_permissions: { required: ["none"] }`)
- `release/` — Generated by `npm run package`:
  - `pinmark-chromium-v<version>.zip`
  - `pinmark-firefox-v<version>.zip`
  - `pinmark-source-v<version>.zip`

---

## Loading Unpacked Locally

### Microsoft Edge / Google Chrome / Brave
1. Run `npm run build`.
2. Open `edge://extensions` (or `chrome://extensions`).
3. Toggle **Developer mode** ON.
4. Click **Load unpacked** and select the `dist/chromium/` folder.

### Mozilla Firefox
1. Run `npm run build`.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on...** and select `dist/firefox/manifest.json`.

---

## Testing Core Workflows

1. **Restricted-page safety:** Open `edge://extensions`, `chrome://extensions`, or `about:debugging` and click the PinMark icon — verify the friendly notice appears instead of failing silently.
2. **Full-page capture:** Navigate to a long webpage with a sticky top navbar (e.g. a documentation page or GitHub repo) and click **Capture Full Page** (or press `Alt+Shift+F`). Verify the progress pill counts frames cleanly, fixed headers do not duplicate, and the original scroll position is restored.
3. **Region & Delayed capture:** Select **3s** delay and click **Visible Area** to capture an open dropdown menu, or click **Select Region** and drag a box over a single component.
4. **Annotations & Exports:** Place 2–3 numbered pins (`P`), draw an arrow (`A`) and blur redaction (`B`), test Undo/Redo (`Ctrl+Z` / `Ctrl+Shift+Z`), copy the annotated PNG, export a multi-page PDF bug report, copy Markdown, and test Session JSON export + re-import.

---

## Publishing for Free (₹0)

See [STORE_LISTING.md](STORE_LISTING.md) for copy-paste descriptions, permission justifications, Firefox AMO source-review notes, and step-by-step free submission instructions for **Microsoft Edge Add-ons**, **Firefox AMO**, and **GitHub Releases**. Privacy policy lives in [PRIVACY.md](PRIVACY.md) and [docs/privacy.html](docs/privacy.html) (GitHub Pages ready).

## License

MIT © 2026 Om Prasanna Sahoo
