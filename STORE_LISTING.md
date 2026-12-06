# PinMark — ₹0 Store Listing & Publishing Guide (Edge Add-ons, Firefox AMO & GitHub)

> Last Updated: 2026-12-05

Use this single source of truth to publish PinMark for **₹0** on **Microsoft Edge Add-ons** (free), **Firefox Add-ons / AMO** (free), and **GitHub Releases** (free).

---

## 1. Store Listing Copy (Ready to Paste)

**Extension Name**
PinMark — Visual Feedback & Bug Reporter

**Short Description** *(130 characters)*
Capture full pages or regions, annotate bugs with numbered pins and redactions, and export PNG, PDF, or Markdown — 100% offline.

**Single Purpose Statement**
Capture screenshots of web pages, annotate visual bugs and feedback with numbered pins and redactions, and export bug reports locally as PNG, PDF, Markdown, or JSON.

**Category**
- **Microsoft Edge Add-ons:** Developer Tools (or Productivity)
- **Firefox AMO:** Web Development

**Primary Language**
English

**Detailed Description**
Turn any webpage into a clear, developer-ready visual bug report in seconds — with zero accounts, zero logins, and zero cloud uploads.

KEY FEATURES
- Capture full scrolling pages, the visible viewport, or any drag-selected region
- Optional 3-second or 5-second delay timer to capture hover states, tooltips, and dropdown menus
- Automatically records technical bug context: URL, viewport size, screen resolution, display scaling, browser & OS version, timestamp, broken images count, and viewport meta tag
- Full visual annotation studio with numbered comment pins, directional arrows, rectangle highlights, freehand drawing, pixelation blur redaction for sensitive info, and text labels
- Select, move, resize, edit text inline, and Undo/Redo without flattening your screenshot
- Scrub or uncheck sensitive metadata fields (like URL tokens) before exporting
- One-click Copy Annotated PNG to paste straight into GitHub Issues, Jira, Slack, or Discord
- Download full-resolution PNG, multi-page PDF bug reports with optional pin thumbnails, GitHub/Linear/Notion-ready Markdown, or portable Session JSON backups
- Drop or paste any local or mobile screenshot to annotate it in the same studio
- Dark and Light themes, keyboard shortcuts, and offline recent-report history

HOW TO USE
1. Open any webpage and click the PinMark toolbar icon (or press Alt+Shift+F for full page / Alt+Shift+V for visible area).
2. Choose Full Page, Visible Area, or Select Region (with an optional 3s/5s delay).
3. Drop numbered pins, arrows, boxes, blur redactions, or text callouts on the screenshot and describe each issue with a severity level.
4. Click Export to copy the image or Markdown, download a PDF bug report, or save a portable JSON backup.

PRIVACY FIRST
PinMark runs 100% locally in your browser. It requires no account, makes zero network requests, collects zero analytics, and requests only minimal active-tab permissions when you click capture.

SUPPORT & SOURCE CODE
Open-source under the MIT License: https://github.com/omprasanna/PinMark

---

## 2. Permissions Justification (Copy-Paste for Store Reviewers)

PinMark intentionally requests **zero `<all_urls>` host permissions**.

| Permission | Type | Plain-English Reviewer Justification |
|---|---|---|
| `activeTab` | `permissions` | Grants temporary, on-demand access exclusively to the current tab when the user clicks a capture action in the popup or triggers a keyboard shortcut, allowing PinMark to capture the tab screenshot and read page dimensions/metadata. |
| `scripting` | `permissions` | Injects PinMark's self-contained capture helper script into the active tab on demand to scroll the page, temporarily hide duplicated sticky/fixed headers during full-page stitching, display capture progress/countdown/region selection overlays, and extract technical environment metadata. |
| `storage` | `permissions` | Stores user preferences locally (Dark/Light theme, default delay timer, PDF thumbnail preference) and tracks an ephemeral capture lock so rapid duplicate clicks cannot overlap captures. |

---

## 3. Privacy & Data Disclosure Form Answers

- **Does this extension collect or transmit user data?** **No.**
- **Firefox AMO `data_collection_permissions`:** Already declared in `dist/firefox/manifest.json` as `"required": ["none"]`.
- **Privacy Policy URL (Free via GitHub Pages):**
  1. In GitHub repo **Settings → Pages**, set Source to **Deploy from a branch**, Branch **`main`**, Folder **`/docs`**, and click Save.
  2. Your live free Privacy Policy URL will be:
     `https://omprasanna.github.io/PinMark/privacy.html`

---

## 4. Packaging & Submission Steps (₹0 Total Cost)

### Build All Release Packages Locally
```bash
npm ci
npm test
npm run package
```

This creates three ready-to-upload files inside `release/`:
1. `release/pinmark-chromium-v1.0.0.zip` → Upload to **Microsoft Edge Partner Center** (free) & GitHub Releases
2. `release/pinmark-firefox-v1.0.0.zip` → Upload to **Firefox Add-ons (AMO)** (free) & GitHub Releases
3. `release/pinmark-source-v1.0.0.zip` → Upload as the **Source Code archive** during Firefox AMO submission

### Microsoft Edge Add-ons (Free — ₹0)
1. Register for free at https://partner.microsoft.com/dashboard/microsoftedge (no registration fee).
2. Create a new extension → upload `release/pinmark-chromium-v1.0.0.zip`.
3. Paste the listing copy, permission justifications, and GitHub Pages Privacy Policy URL above.
4. Add icons & 1–3 screenshots (`1280×800`) and submit.

### Firefox Add-ons / AMO (Free — ₹0)
1. Sign in for free at https://addons.mozilla.org/developers/addon/submit/distribution.
2. Choose **On this site** → upload `release/pinmark-firefox-v1.0.0.zip`.
3. When asked **"Do you need to submit source code?"**, select **Yes** and upload `release/pinmark-source-v1.0.0.zip`.
4. Paste these exact **Reviewer Build Instructions** into the AMO reviewer notes box:
   ```text
   Environment: Node.js 22+ (npm 10+) on Linux/macOS/Windows.
   Steps to reproduce dist/firefox/:
   1. Extract the source archive.
   2. Run: npm ci
   3. Run: npm run build
   4. The exact Firefox add-on output is generated in dist/firefox/ (packaged by scripts/package.mjs into release/pinmark-firefox-v1.0.0.zip).
   ```

### GitHub Releases (Free — ₹0)
Push a version tag and GitHub Actions automatically tests, builds, and attaches all three ZIPs to a GitHub Release:
```bash
git tag v1.0.0
git push origin v1.0.0
```

---

## 5. Graphics & Store Assets Checklist

| Asset | Dimensions | Status | Notes |
|---|---|---|---|
| Extension Icon (`icon128.png`) | 128×128 PNG | ✅ Ready (`public/icons/icon128.png`) | Used in manifest & AMO |
| Edge Store Logo | 300×300 PNG | ⬜ Optional export | Scale PinMark emblem for Edge Partner Center |
| Screenshot 1 (Required) | 1280×800 PNG | ⬜ Capture after loading unpacked | Full Annotation Studio with numbered pins + Issues sidebar |
| Screenshot 2 (Recommended) | 1280×800 PNG | ⬜ Capture after loading unpacked | Popup quick-launch + Region selector / Delay timer |
| Screenshot 3 (Recommended) | 1280×800 PNG | ⬜ Capture after loading unpacked | Exported PDF Bug Report & Markdown preview |
| Small Promo Tile (Edge) | 440×280 PNG | ⬜ Recommended | Clean dark gradient with PinMark headline |

---

## Version History

| Version | Date | Changes | Status |
|---|---|---|---|
| 1.0.0 | 2026-12-05 | Initial release: Full-page/visible/region/delayed capture, vector annotation studio, PNG/Clipboard/PDF/Markdown/JSON exports, dual Edge & Firefox MV3 builds. | Ready to Submit |
