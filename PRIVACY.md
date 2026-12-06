# Privacy Policy for PinMark

**Last updated:** December 5, 2026

PinMark (**PinMark — Visual Feedback & Bug Reporter**) is designed to work **100% locally inside your browser**. No account is required, no backend server exists, and no data ever leaves your device.

## What Data PinMark Processes

When you explicitly trigger a capture (by clicking a capture button in the extension popup or pressing a PinMark keyboard shortcut), PinMark temporarily reads the active tab to:

- Capture the screenshot you requested (visible area, selected region, or full scrolling page).
- Collect technical environment details for your bug report: page title, page URL, viewport size, screen resolution, device pixel ratio, estimated zoom, browser name/version, operating system, local timestamp/timezone, broken image count, and viewport meta tag.

You can view, edit, redact (for example, strip URL query tokens), or uncheck any metadata field before exporting your report.

## How Data Is Stored

- **Screenshots and saved annotation sessions** are stored locally in your browser's **IndexedDB** storage so you can reopen recent reports offline.
- **User preferences** (Dark/Light theme, capture delay timer, and PDF thumbnail preference) are stored locally in your browser's extension storage (`storage.local`).
- Nothing is synced to cloud servers or uploaded anywhere.

## Third-Party Services & Network Requests

PinMark makes **zero external network requests**. It uses **no analytics, no telemetry, no crash reporters, no trackers, no cookies, and no external APIs or CDNs**. All libraries (including PDF generation) are bundled directly inside the extension.

## Data Sharing

PinMark does not collect, sell, rent, or share any user data with third parties. Files you export (PNG, PDF, Markdown, or Session JSON) are saved directly to your own computer or copied to your own clipboard only when you click an export option.

## Data Retention and Deletion

Saved reports remain in your browser's local storage only until you delete them. You can delete any individual report or click **Clear All** in the PinMark popup at any time, or uninstall the extension to remove all locally stored data automatically.

## Changes to This Policy

If PinMark's privacy practices ever change, this policy will be updated in the repository and reflected in the extension's release notes.

## Contact

For privacy questions, security disclosures, or support, please open an issue at:
https://github.com/omprasanna/PinMark/issues
