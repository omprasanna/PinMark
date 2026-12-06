import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { renderIcon } from './generate-icons.mjs';

const ROOT = process.cwd();
const OUT_DIR = path.resolve(ROOT, 'store-assets', 'firefox');
const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pinmark-amo-assets-'));

function findBrowser() {
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('Could not find Chrome or Edge binary.');
}

const BROWSER_BIN = findBrowser();

const BASE_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 900px;
    overflow: hidden;
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Inter, Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
    color: #f8fafc;
  }
`;

const PINMARK_ICON_SVG = (size = 40) => `
<svg width="${size}" height="${size}" viewBox="0 0 128 128" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="pmBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#4f46e5"/>
      <stop offset="100%" stop-color="#7c3aed"/>
    </linearGradient>
    <radialGradient id="pmSheen" cx="28%" cy="22%" r="60%">
      <stop offset="0%" stop-color="#c7d2fe" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#4f46e5" stop-opacity="0"/>
    </radialGradient>
    <filter id="pinShadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#0f172a" flood-opacity="0.35"/>
    </filter>
  </defs>
  <rect x="4" y="4" width="120" height="120" rx="28" fill="url(#pmBg)"/>
  <rect x="4" y="4" width="120" height="120" rx="28" fill="url(#pmSheen)"/>
  <path filter="url(#pinShadow)"
    d="M64 22C47.43 22 34 35.43 34 52c0 20.8 23.6 46.8 27.6 51.1a3.2 3.2 0 0 0 4.8 0C70.4 98.8 94 72.8 94 52c0-16.57-13.43-30-30-30z"
    fill="#ffffff"/>
  <circle cx="64" cy="51" r="13.5" fill="#4338ca"/>
  <circle cx="64" cy="51" r="9.2" fill="#f43f5e"/>
</svg>`;

/**
 * Renders 1200x900 CSS at 2x DPR = exact 2400x1800 PNG (Firefox AMO's recommended screenshot size).
 */
function renderAmoScreenshot(name, html) {
  const htmlPath = path.join(TMP_DIR, `${name}.html`);
  const outPath = path.join(OUT_DIR, `${name}.png`);
  fs.writeFileSync(htmlPath, html, 'utf8');

  const userDataDir = path.join(TMP_DIR, `profile-${name}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  execFileSync(
    BROWSER_BIN,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--force-device-scale-factor=2',
      `--user-data-dir=${userDataDir}`,
      '--window-size=1200,900',
      `--screenshot=${outPath}`,
      '--virtual-time-budget=1500',
      pathToFileURL(htmlPath).href,
    ],
    { stdio: 'pipe' },
  );

  const buf = fs.readFileSync(outPath);
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  if (w !== 2400 || h !== 1800) {
    throw new Error(`${name}.png has size ${w}x${h}, expected 2400x1800`);
  }
  console.log(`Created store-assets/firefox/${name}.png (${w}x${h}, ${(buf.length / 1024).toFixed(1)} KB)`);
}

// Screenshot 1: Full PinMark Annotation Studio (2400x1800)
const AMO_SHOT_1 = `<!DOCTYPE html><html><head><style>
  ${BASE_CSS}
  body { background: #0b1120; display: flex; flex-direction: column; }
  .top-bar {
    height: 58px;
    background: #111827;
    border-bottom: 1px solid #263248;
    padding: 0 18px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 16px; }
  .toolbar { display: flex; align-items: center; gap: 6px; }
  .tbtn {
    padding: 6px 10px;
    border-radius: 8px;
    font-size: 12px;
    font-weight: 600;
    color: #94a3b8;
    border: 1px solid transparent;
  }
  .tbtn.active { background: rgba(99, 102, 241, 0.18); border-color: #6366f1; color: #a5b4fc; }
  .sep { width: 1px; height: 22px; background: #334155; margin: 0 3px; }
  .swatch { width: 17px; height: 17px; border-radius: 999px; }
  .swatch.active { box-shadow: 0 0 0 2px #111827, 0 0 0 4px #ef4444; }
  .exp-btn {
    padding: 8px 15px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 700;
    background: linear-gradient(135deg, #4f46e5, #6366f1);
    color: #fff;
  }
  .main { flex: 1; display: flex; min-height: 0; }
  .stage {
    flex: 1;
    background: #060a14;
    background-image: radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px);
    background-size: 20px 20px;
    padding: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .shot {
    width: 784px;
    height: 750px;
    border-radius: 14px;
    background: #ffffff;
    color: #0f172a;
    border: 1px solid #334155;
    box-shadow: 0 24px 58px rgba(0,0,0,0.55);
    overflow: hidden;
    position: relative;
  }
  .web-header {
    height: 60px;
    background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
    padding: 0 26px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .web-brand { font-size: 18px; font-weight: 800; color: #0f172a; }
  .web-nav { display: flex; gap: 22px; font-size: 13.5px; color: #475569; font-weight: 600; }
  .web-body { padding: 28px; }
  .web-title { font-size: 26px; font-weight: 800; color: #0f172a; }
  .web-sub { font-size: 14px; color: #64748b; margin-top: 6px; }
  .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 26px; }
  .plan {
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    padding: 20px 18px;
    background: #ffffff;
  }
  .plan.pro { border: 2px solid #4f46e5; background: #f5f3ff; }
  .plan-name { font-size: 15px; font-weight: 700; color: #1e293b; }
  .plan-price { font-size: 28px; font-weight: 800; margin: 10px 0; color: #0f172a; }
  .plan-feat { font-size: 12.5px; color: #475569; margin: 7px 0; }
  .plan-btn {
    margin-top: 16px;
    width: 100%;
    text-align: center;
    padding: 10px;
    border-radius: 8px;
    background: #4f46e5;
    color: #fff;
    font-weight: 700;
    font-size: 13px;
  }
  .billing-box {
    margin-top: 28px;
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    padding: 22px;
    background: #f8fafc;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .blur-mask {
    width: 240px;
    height: 32px;
    border-radius: 6px;
    background: repeating-linear-gradient(90deg, #64748b 0 11px, #94a3b8 11px 22px, #475569 22px 33px, #cbd5e1 33px 44px);
    border: 2px dashed #64748b;
    margin-top: 8px;
  }
  .footer-note {
    margin-top: 26px;
    padding-top: 18px;
    border-top: 1px solid #e2e8f0;
    display: flex;
    justify-content: space-between;
    font-size: 12.5px;
    color: #64748b;
  }
  .ann-box {
    position: absolute;
    top: 170px;
    left: 268px;
    width: 248px;
    height: 248px;
    border: 4px solid #ef4444;
    border-radius: 12px;
  }
  .ann-label {
    position: absolute;
    top: 432px;
    left: 292px;
    background: #f97316;
    color: #fff;
    font-weight: 700;
    font-size: 13.5px;
    padding: 6px 12px;
    border-radius: 8px;
    border: 2px solid #fff;
    box-shadow: 0 8px 18px rgba(0,0,0,0.3);
  }
  .pin {
    position: absolute;
    width: 34px;
    height: 34px;
    border-radius: 999px;
    border: 3px solid #ffffff;
    font-size: 15px;
    font-weight: 800;
    color: #fff;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 6px 16px rgba(0,0,0,0.4);
  }
  .pin.pulse::after {
    content: "";
    position: absolute;
    inset: -10px;
    border-radius: 999px;
    border: 3px dashed #6366f1;
  }
  .sidebar {
    width: 356px;
    background: #111827;
    border-left: 1px solid #263248;
    display: flex;
    flex-direction: column;
  }
  .sb-top { padding: 16px; border-bottom: 1px solid #263248; display: flex; flex-direction: column; gap: 12px; }
  .lbl { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; margin-bottom: 5px; }
  .inp {
    width: 100%;
    background: #1e293b;
    border: 1px solid #334155;
    border-radius: 8px;
    padding: 8px 10px;
    font-size: 13px;
    color: #f1f5f9;
    font-weight: 600;
  }
  .tabs { display: grid; grid-template-columns: 1fr 1fr; padding: 8px; gap: 6px; border-bottom: 1px solid #263248; }
  .tab { text-align: center; padding: 8px; border-radius: 8px; font-size: 13px; font-weight: 700; color: #94a3b8; }
  .tab.active { background: rgba(99, 102, 241, 0.16); color: #818cf8; }
  .issues { padding: 14px; display: flex; flex-direction: column; gap: 12px; }
  .card {
    background: #1e293b;
    border: 1px solid #263248;
    border-radius: 12px;
    padding: 13px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .card.active { background: rgba(99, 102, 241, 0.15); border-color: #6366f1; }
  .card-row { display: flex; align-items: center; gap: 8px; }
  .cnum { width: 24px; height: 24px; border-radius: 999px; font-size: 12px; font-weight: 800; display: flex; align-items: center; justify-content: center; color: #fff; }
  .csev { font-size: 11px; font-weight: 800; padding: 3px 9px; border-radius: 999px; }
  .ctitle { background: #111827; border: 1px solid #263248; border-radius: 7px; padding: 7px 9px; font-size: 12.5px; font-weight: 700; }
  .cdesc { background: #111827; border: 1px solid #263248; border-radius: 7px; padding: 7px 9px; font-size: 12px; color: #94a3b8; line-height: 1.45; }
</style></head><body>
  <div class="top-bar">
    <div class="brand">${PINMARK_ICON_SVG(30)}<span>PinMark Studio</span></div>
    <div class="toolbar">
      <span class="tbtn">Select V</span>
      <span class="tbtn active">Pin P</span>
      <span class="tbtn">Arrow A</span>
      <span class="tbtn">Box R</span>
      <span class="tbtn">Pen D</span>
      <span class="tbtn">Blur B</span>
      <span class="tbtn">Text T</span>
      <span class="sep"></span>
      <span class="swatch active" style="background:#ef4444;"></span>
      <span class="swatch" style="background:#f97316;"></span>
      <span class="swatch" style="background:#3b82f6;"></span>
      <span class="swatch" style="background:#22c55e;"></span>
      <span class="swatch" style="background:#a855f7;"></span>
      <span class="sep"></span>
      <span class="tbtn">S</span>
      <span class="tbtn active">M</span>
      <span class="tbtn">L</span>
      <span class="sep"></span>
      <span class="tbtn active">Fit</span>
      <span class="tbtn">100%</span>
    </div>
    <div class="exp-btn">Export ▾</div>
  </div>
  <div class="main">
    <div class="stage">
      <div class="shot">
        <div class="web-header">
          <div class="web-brand">CloudScale Pricing</div>
          <div class="web-nav"><span>Product</span><span>Pricing</span><span>Docs</span><span>Sign in</span></div>
        </div>
        <div class="web-body">
          <div class="web-title">Simple, predictable pricing</div>
          <div class="web-sub">Scale from solo prototype to global team without surprises.</div>
          <div class="cards">
            <div class="plan">
              <div class="plan-name">Starter</div>
              <div class="plan-price">$0</div>
              <div class="plan-feat">✓ 3 active projects</div>
              <div class="plan-feat">✓ Community support</div>
              <div class="plan-btn" style="background:#334155;">Get Started</div>
            </div>
            <div class="plan pro">
              <div class="plan-name">Pro Team</div>
              <div class="plan-price">$29/mo</div>
              <div class="plan-feat">✓ Unlimited workspaces</div>
              <div class="plan-feat">✓ Priority SLA &amp; SSO</div>
              <div class="plan-btn">Upgrade Now</div>
            </div>
            <div class="plan">
              <div class="plan-name">Enterprise</div>
              <div class="plan-price">Custom</div>
              <div class="plan-feat">✓ Dedicated VPC</div>
              <div class="plan-feat">✓ Audit logs</div>
              <div class="plan-btn" style="background:#0f172a;">Contact Sales</div>
            </div>
          </div>
          <div class="billing-box">
            <div>
              <div style="font-weight:700;font-size:14px;">Saved Billing Email &amp; API Key</div>
              <div class="blur-mask"></div>
            </div>
            <div style="font-size:12.5px;color:#475569;font-weight:600;">Masked locally before export</div>
          </div>
          <div class="footer-note">
            <span>All plans include automatic SSL &amp; 99.99% uptime SLA.</span>
            <span>Need help? Contact QA Engineering</span>
          </div>
        </div>
        <div class="ann-box"></div>
        <svg style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;">
          <defs>
            <marker id="ah" markerWidth="10" markerHeight="10" refX="8" refY="3.5" orient="auto">
              <polygon points="0 0, 10 3.5, 0 7" fill="#3b82f6"/>
            </marker>
          </defs>
          <line x1="612" y1="100" x2="698" y2="39" stroke="#3b82f6" stroke-width="4.5" stroke-linecap="round" marker-end="url(#ah)"/>
        </svg>
        <div class="ann-label">Annual discount toggle missing</div>
        <div class="pin pulse" style="background:#ef4444; top:156px; left:254px;">1</div>
        <div class="pin" style="background:#3b82f6; top:88px; left:590px;">2</div>
        <div class="pin" style="background:#22c55e; top:498px; left:262px;">3</div>
      </div>
    </div>
    <div class="sidebar">
      <div class="sb-top">
        <div>
          <div class="lbl">Report Title</div>
          <div class="inp">Pricing Page Pre-Launch QA Audit</div>
        </div>
        <div>
          <div class="lbl">Summary Notes</div>
          <div class="inp" style="font-weight:400;color:#cbd5e1;font-size:12px;line-height:1.45;">Found 2 UI regressions on Firefox 142 (1440×900). Sensitive billing email redacted with Blur tool.</div>
        </div>
      </div>
      <div class="tabs">
        <div class="tab active">Issues (3)</div>
        <div class="tab">Metadata</div>
      </div>
      <div class="issues">
        <div class="card active">
          <div class="card-row">
            <span class="cnum" style="background:#ef4444;">1</span>
            <span class="csev" style="background:rgba(239,68,68,0.18);color:#f87171;">Critical</span>
          </div>
          <div class="ctitle">Missing annual billing toggle on Pro card</div>
          <div class="cdesc">Monthly/Yearly switch is missing above the pricing grid; breaks 20% discount flow.</div>
        </div>
        <div class="card">
          <div class="card-row">
            <span class="cnum" style="background:#3b82f6;">2</span>
            <span class="csev" style="background:rgba(249,115,22,0.18);color:#fb923c;">Major</span>
          </div>
          <div class="ctitle">Sign in link lacks focus ring contrast</div>
          <div class="cdesc">Top-right header action fails WCAG AA contrast on hover.</div>
        </div>
        <div class="card">
          <div class="card-row">
            <span class="cnum" style="background:#22c55e;">3</span>
            <span class="csev" style="background:rgba(59,130,246,0.18);color:#60a5fa;">Suggestion</span>
          </div>
          <div class="ctitle">Billing email redacted safely</div>
          <div class="cdesc">Pixelated irreversibly before exporting PDF and PNG.</div>
        </div>
      </div>
    </div>
  </div>
</body></html>`;

// Screenshot 2: Capture Modes & Popup (2400x1800)
const AMO_SHOT_2 = `<!DOCTYPE html><html><head><style>
  ${BASE_CSS}
  body {
    background: linear-gradient(135deg, #0b1120 0%, #172554 100%);
    padding: 44px 48px;
    display: flex;
    flex-direction: column;
    gap: 28px;
    position: relative;
  }
  .dots {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px);
    background-size: 20px 20px;
    pointer-events: none;
  }
  .hdr { position: relative; display: flex; align-items: center; justify-content: space-between; }
  .hdr h1 { font-size: 32px; font-weight: 800; letter-spacing: -0.02em; }
  .hdr p { color: #cbd5e1; font-size: 15.5px; margin-top: 6px; }
  .pill {
    padding: 8px 14px;
    border-radius: 999px;
    background: rgba(34, 197, 94, 0.16);
    border: 1px solid rgba(34, 197, 94, 0.45);
    color: #86efac;
    font-size: 13px;
    font-weight: 700;
  }
  .grid { position: relative; flex: 1; display: flex; gap: 32px; align-items: center; }
  .browser {
    flex: 1;
    height: 685px;
    border-radius: 16px;
    background: #f8fafc;
    color: #0f172a;
    border: 1px solid #334155;
    box-shadow: 0 26px 60px rgba(0,0,0,0.55);
    overflow: hidden;
    position: relative;
  }
  .bbar {
    height: 46px;
    background: #1e293b;
    padding: 0 16px;
    display: flex;
    align-items: center;
    gap: 12px;
    color: #cbd5e1;
    font-size: 12.5px;
  }
  .urlbar {
    flex: 1;
    background: #0f172a;
    border: 1px solid #334155;
    border-radius: 999px;
    padding: 6px 14px;
    font-family: ui-monospace, Consolas, monospace;
    font-size: 12px;
    color: #94a3b8;
  }
  .dim-layer { position: absolute; inset: 46px 0 0 0; background: rgba(15, 23, 42, 0.42); }
  .region-banner {
    position: absolute;
    top: 74px;
    left: 50%;
    transform: translateX(-50%);
    background: rgba(15, 23, 42, 0.94);
    color: #f8fafc;
    padding: 9px 18px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 600;
    border: 1px solid rgba(148, 163, 184, 0.35);
    box-shadow: 0 12px 26px rgba(0,0,0,0.4);
    white-space: nowrap;
  }
  .region-cutout {
    position: absolute;
    top: 174px;
    left: 66px;
    width: 550px;
    height: 340px;
    background: #ffffff;
    border: 2.5px solid #6366f1;
    border-radius: 4px;
    box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.22);
    padding: 26px;
  }
  .dims {
    position: absolute;
    top: -34px;
    left: 0;
    background: #4f46e5;
    color: #fff;
    padding: 4px 10px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 700;
    font-family: ui-monospace, Consolas, monospace;
  }
  .progress-pill {
    position: absolute;
    bottom: 24px;
    right: 24px;
    background: rgba(15, 23, 42, 0.95);
    color: #f8fafc;
    padding: 10px 16px;
    border-radius: 999px;
    font-size: 13px;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 10px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    box-shadow: 0 12px 28px rgba(0,0,0,0.45);
  }
  .spin-dot { width: 12px; height: 12px; border-radius: 999px; border: 2.5px solid #818cf8; border-top-color: transparent; }
  .popup {
    width: 344px;
    border-radius: 16px;
    background: #0b1120;
    border: 1px solid #334155;
    box-shadow: 0 28px 64px rgba(0,0,0,0.65);
    overflow: hidden;
  }
  .p-hdr {
    padding: 14px 16px;
    background: #111827;
    border-bottom: 1px solid #263248;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .p-body { padding: 14px 16px; display: flex; flex-direction: column; gap: 11px; }
  .p-primary {
    background: linear-gradient(135deg, #4f46e5, #6366f1);
    color: #fff;
    padding: 12px 14px;
    border-radius: 10px;
    font-weight: 700;
    font-size: 13.5px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .kbd { font-family: ui-monospace, Consolas, monospace; font-size: 11px; padding: 2px 6px; border-radius: 5px; background: rgba(0,0,0,0.28); }
  .p-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .p-btn {
    background: #111827;
    border: 1px solid #263248;
    border-radius: 9px;
    padding: 10px;
    text-align: center;
    font-weight: 600;
    font-size: 13px;
  }
  .p-btn.hi { border-color: #6366f1; background: rgba(99, 102, 241, 0.16); color: #c7d2fe; }
  .p-delay { display: flex; justify-content: space-between; align-items: center; }
  .d-group { display: flex; gap: 4px; background: #1e293b; border: 1px solid #263248; padding: 3px; border-radius: 9px; }
  .d-item { padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 700; color: #94a3b8; }
  .d-item.active { background: #6366f1; color: #fff; }
  .recent-lbl { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; margin-top: 6px; }
  .r-item {
    background: #111827;
    border: 1px solid #263248;
    border-radius: 10px;
    padding: 10px;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .r-thumb { width: 46px; height: 36px; border-radius: 6px; background: linear-gradient(135deg, #1e293b, #312e81); border: 1px solid #334155; }
  .p-foot {
    padding: 11px 16px;
    background: #111827;
    border-top: 1px solid #263248;
    display: flex;
    justify-content: space-between;
    font-size: 11.5px;
    color: #94a3b8;
  }
</style></head><body>
  <div class="dots"></div>
  <div class="hdr">
    <div>
      <h1>Full-Page, Visible, Region &amp; Delayed Capture</h1>
      <p>Neutralizes sticky headers during scroll-and-stitch, captures hover menus with 3s/5s delay, and stores history locally.</p>
    </div>
    <div class="pill">Zero Data Collection</div>
  </div>
  <div class="grid">
    <div class="browser">
      <div class="bbar">
        <span style="color:#f87171;">●</span><span style="color:#fbbf24;">●</span><span style="color:#4ade80;">●</span>
        <div class="urlbar">https://app.example.com/analytics/overview</div>
        ${PINMARK_ICON_SVG(24)}
      </div>
      <div class="dim-layer"></div>
      <div class="region-banner">Drag to select capture region · Press Esc to cancel</div>
      <div class="region-cutout">
        <div class="dims">550 × 340 px</div>
        <div style="font-size:19px;font-weight:800;color:#0f172a;">Monthly Revenue &amp; Conversion</div>
        <div style="font-size:13px;color:#64748b;margin-top:4px;">Selected UI component captured cleanly at native display DPI</div>
        <div style="display:flex;gap:16px;align-items:flex-end;height:200px;margin-top:22px;padding:14px;background:#f8fafc;border-radius:10px;border:1px solid #e2e8f0;">
          <div style="flex:1;height:48%;background:#818cf8;border-radius:6px 6px 0 0;"></div>
          <div style="flex:1;height:66%;background:#6366f1;border-radius:6px 6px 0 0;"></div>
          <div style="flex:1;height:54%;background:#818cf8;border-radius:6px 6px 0 0;"></div>
          <div style="flex:1;height:86%;background:#4f46e5;border-radius:6px 6px 0 0;"></div>
          <div style="flex:1;height:72%;background:#6366f1;border-radius:6px 6px 0 0;"></div>
          <div style="flex:1;height:95%;background:#7c3aed;border-radius:6px 6px 0 0;"></div>
        </div>
      </div>
      <div class="progress-pill">
        <span class="spin-dot"></span>
        <span>Capturing 3 / 5...</span>
        <span style="padding:3px 9px;border-radius:999px;background:rgba(255,255,255,0.1);font-size:11.5px;">Cancel</span>
      </div>
    </div>

    <div class="popup">
      <div class="p-hdr">
        ${PINMARK_ICON_SVG(34)}
        <div>
          <div style="font-weight:800;font-size:15px;">PinMark</div>
          <div style="font-size:11.5px;color:#94a3b8;">100% Local Bug Reporter</div>
        </div>
      </div>
      <div class="p-body">
        <div class="p-primary">
          <span>Capture Full Page</span>
          <span class="kbd">Alt+Shift+F</span>
        </div>
        <div class="p-row2">
          <div class="p-btn">Visible Area</div>
          <div class="p-btn hi">Select Region</div>
        </div>
        <div class="p-delay">
          <div class="d-group">
            <span class="d-item">Now</span>
            <span class="d-item active">3s</span>
            <span class="d-item">5s</span>
          </div>
          <div class="p-btn" style="padding:7px 12px;font-size:12px;">+ Open Image</div>
        </div>
        <div class="recent-lbl">Recent Reports (3)</div>
        <div class="r-item">
          <div class="r-thumb"></div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:12.5px;">Pricing Page QA Audit</div>
            <div style="font-size:11px;color:#94a3b8;">cloudscale.app · 4m ago · <span style="color:#818cf8;font-weight:700;">3 pins</span></div>
          </div>
        </div>
        <div class="r-item">
          <div class="r-thumb"></div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:12.5px;">Checkout Mobile Overflow</div>
            <div style="font-size:11px;color:#94a3b8;">shop.example.com · 2h ago · <span style="color:#818cf8;font-weight:700;">5 pins</span></div>
          </div>
        </div>
        <div class="r-item">
          <div class="r-thumb"></div>
          <div style="flex:1;min-width:0;">
            <div style="font-weight:700;font-size:12.5px;">Analytics Chart Tooltip</div>
            <div style="font-size:11px;color:#94a3b8;">app.example.com · 1d ago · <span style="color:#818cf8;font-weight:700;">2 pins</span></div>
          </div>
        </div>
      </div>
      <div class="p-foot">
        <span>Local storage: <strong style="color:#f1f5f9;">3.8 MB</strong></span>
        <span style="color:#f43f5e;font-weight:700;">Clear All</span>
      </div>
    </div>
  </div>
</body></html>`;

// Screenshot 3: Exports & Metadata Scrubbing (2400x1800, Firefox 142)
const AMO_SHOT_3 = `<!DOCTYPE html><html><head><style>
  ${BASE_CSS}
  body {
    background: linear-gradient(135deg, #060a14 0%, #111827 55%, #1e1b4b 100%);
    padding: 44px 48px;
    display: flex;
    flex-direction: column;
    gap: 28px;
    position: relative;
  }
  .dots {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px);
    background-size: 20px 20px;
    pointer-events: none;
  }
  .hdr { position: relative; display: flex; justify-content: space-between; align-items: center; }
  .hdr h1 { font-size: 32px; font-weight: 800; letter-spacing: -0.02em; }
  .hdr p { color: #cbd5e1; font-size: 15.5px; margin-top: 6px; }
  .cols { position: relative; flex: 1; display: grid; grid-template-columns: 290px 1fr 315px; gap: 22px; align-items: stretch; }
  .panel {
    background: #111827;
    border: 1px solid #263248;
    border-radius: 16px;
    padding: 20px;
    box-shadow: 0 22px 50px rgba(0,0,0,0.48);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .p-title { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #818cf8; margin-bottom: 4px; }
  .menu-item {
    background: #1e293b;
    border: 1px solid #334155;
    border-radius: 10px;
    padding: 13px 14px;
  }
  .menu-item.hi { background: rgba(99, 102, 241, 0.18); border-color: #6366f1; }
  .mi-h { font-size: 14px; font-weight: 700; color: #f8fafc; }
  .mi-s { font-size: 12px; color: #94a3b8; margin-top: 3px; }
  .pdf-sheet {
    background: #ffffff;
    color: #0f172a;
    border-radius: 12px;
    padding: 22px;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 14px;
    box-shadow: 0 14px 36px rgba(0,0,0,0.35);
  }
  .pdf-banner {
    background: #4f46e5;
    color: #fff;
    padding: 13px 16px;
    border-radius: 8px;
    display: flex;
    justify-content: space-between;
    font-weight: 700;
    font-size: 13.5px;
  }
  .pdf-tbl { border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; font-size: 12px; }
  .pdf-row { display: grid; grid-template-columns: 118px 1fr; padding: 8px 11px; border-bottom: 1px solid #e2e8f0; }
  .pdf-row:nth-child(odd) { background: #f8fafc; }
  .pdf-issue {
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 12px;
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .md-box {
    background: #0b1120;
    border: 1px solid #334155;
    border-radius: 10px;
    padding: 14px;
    font-family: ui-monospace, Consolas, monospace;
    font-size: 12px;
    color: #cbd5e1;
    line-height: 1.6;
  }
  .meta-row {
    background: #1e293b;
    border: 1px solid #263248;
    border-radius: 9px;
    padding: 11px 12px;
  }
  .meta-k { font-size: 11.5px; font-weight: 700; color: #94a3b8; display: flex; align-items: center; gap: 7px; }
  .meta-v {
    margin-top: 6px;
    background: #0f172a;
    border: 1px solid #334155;
    border-radius: 6px;
    padding: 6px 8px;
    font-family: ui-monospace, Consolas, monospace;
    font-size: 11.5px;
    color: #e2e8f0;
  }
  .chk { width: 14px; height: 14px; border-radius: 4px; background: #6366f1; color: #fff; font-size: 10px; display: inline-flex; align-items: center; justify-content: center; }
</style></head><body>
  <div class="dots"></div>
  <div class="hdr">
    <div>
      <h1>One-Click Local Exports &amp; Editable Metadata</h1>
      <p>Scrub URL tokens, choose which technical fields to include, and export PNG, PDF, Markdown, or portable Session JSON offline.</p>
    </div>
    ${PINMARK_ICON_SVG(48)}
  </div>
  <div class="cols">
    <div class="panel">
      <div class="p-title">Export Menu (100% Local)</div>
      <div class="menu-item hi">
        <div class="mi-h">Copy Annotated PNG</div>
        <div class="mi-s">Paste directly into GitHub, Jira, Slack</div>
      </div>
      <div class="menu-item">
        <div class="mi-h">Download Annotated PNG</div>
        <div class="mi-s">Full-resolution image with redactions</div>
      </div>
      <div class="menu-item">
        <div class="mi-h">Export PDF Bug Report</div>
        <div class="mi-s">✓ Include cropped pin thumbnails</div>
      </div>
      <div class="menu-item">
        <div class="mi-h">Copy / Download Markdown</div>
        <div class="mi-s">GitHub, Linear, Jira &amp; Notion ready</div>
      </div>
      <div class="menu-item">
        <div class="mi-h">Export / Import Session JSON</div>
        <div class="mi-s">Self-contained portable backup file</div>
      </div>
    </div>

    <div class="panel">
      <div class="p-title">PDF Bug Report &amp; Markdown Preview</div>
      <div class="pdf-sheet">
        <div class="pdf-banner">
          <span>PinMark Visual Bug Report</span>
          <span style="font-weight:400;opacity:0.9;">Dec 6, 2026</span>
        </div>
        <div style="font-size:17px;font-weight:800;">Pricing Page Pre-Launch QA Audit</div>
        <div class="pdf-tbl">
          <div class="pdf-row"><strong>URL</strong><span>https://cloudscale.app/pricing</span></div>
          <div class="pdf-row"><strong>Viewport</strong><span>1440 x 900 px · 1.5x DPR</span></div>
          <div class="pdf-row"><strong>Browser / OS</strong><span>Firefox 142.0 · Windows 10/11</span></div>
          <div class="pdf-row"><strong>DOM Health</strong><span>0 broken images · responsive meta</span></div>
        </div>
        <div class="pdf-issue">
          <span style="width:24px;height:24px;border-radius:999px;background:#4f46e5;color:#fff;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center;">1</span>
          <div style="flex:1;">
            <div style="font-weight:700;font-size:12.5px;">Missing annual billing toggle <span style="background:#fee2e2;color:#b91c1c;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:6px;">CRITICAL</span></div>
            <div style="font-size:11.5px;color:#475569;margin-top:3px;">Switch absent above Pro Team pricing card.</div>
          </div>
          <div style="width:48px;height:48px;border-radius:6px;background:linear-gradient(135deg,#eef2ff,#e0e7ff);border:1px solid #cbd5e1;display:flex;align-items:center;justify-content:center;">
            <span style="width:20px;height:20px;border-radius:999px;background:#ef4444;border:2px solid #fff;color:#fff;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.25);">1</span>
          </div>
        </div>
        <div class="md-box">
          <div style="color:#818cf8;font-weight:700;">## Issues (3)</div>
          <div>- [ ] **#1 [🔴 Critical]** Missing annual billing toggle</div>
          <div>- [ ] **#2 [🟠 Major]** Sign in link lacks focus contrast</div>
          <div>- [ ] **#3 [🔵 Suggestion]** Billing email redacted safely</div>
        </div>
      </div>
    </div>

    <div class="panel">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div class="p-title" style="margin:0;">Auto-Captured Metadata</div>
        <span style="font-size:11px;font-weight:700;padding:4px 9px;border-radius:6px;background:#1e293b;border:1px solid #475569;color:#e2e8f0;">Strip Query</span>
      </div>
      <div class="meta-row">
        <div class="meta-k"><span class="chk">✓</span> URL (Scrubbed)</div>
        <div class="meta-v">https://cloudscale.app/pricing</div>
      </div>
      <div class="meta-row">
        <div class="meta-k"><span class="chk">✓</span> Viewport &amp; DPR</div>
        <div class="meta-v">1440 × 900 px (1.5x)</div>
      </div>
      <div class="meta-row">
        <div class="meta-k"><span class="chk">✓</span> Browser &amp; OS</div>
        <div class="meta-v">Firefox 142.0 · Windows 10/11</div>
      </div>
      <div class="meta-row">
        <div class="meta-k"><span class="chk">✓</span> Broken Images Check</div>
        <div class="meta-v">0 broken images</div>
      </div>
      <div class="meta-row">
        <div class="meta-k"><span class="chk">✓</span> Viewport Meta Tag</div>
        <div class="meta-v">width=device-width, initial-scale=1</div>
      </div>
    </div>
  </div>
</body></html>`;

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 256x256 transparent PNG icon for AMO
  const iconPng = renderIcon(256);
  fs.writeFileSync(path.join(OUT_DIR, 'amo-icon-256x256.png'), iconPng);
  console.log(`Created store-assets/firefox/amo-icon-256x256.png (256x256, ${(iconPng.length / 1024).toFixed(1)} KB)`);

  renderAmoScreenshot('amo-screenshot-1-studio-2400x1800', AMO_SHOT_1);
  renderAmoScreenshot('amo-screenshot-2-capture-2400x1800', AMO_SHOT_2);
  renderAmoScreenshot('amo-screenshot-3-exports-2400x1800', AMO_SHOT_3);

  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  console.log('All Firefox AMO assets generated in store-assets/firefox/.');
}

main();
