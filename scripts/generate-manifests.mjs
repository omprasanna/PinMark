import fs from 'node:fs';
import path from 'node:path';

const pkg = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'),
);

export const EXTENSION_VERSION = pkg.version;

export function buildManifest(target) {
  const base = {
    manifest_version: 3,
    name: 'PinMark — Visual Feedback & Bug Reporter',
    short_name: 'PinMark',
    version: EXTENSION_VERSION,
    description:
      'No-account visual bug reporter. Capture pages or regions, annotate with pins & redactions, and export PNG, PDF, or Markdown.',
    permissions: ['activeTab', 'scripting', 'storage'],
    icons: {
      16: 'icons/icon16.png',
      48: 'icons/icon48.png',
      128: 'icons/icon128.png',
    },
    action: {
      default_title: 'PinMark — Capture & Annotate',
      default_popup: 'popup.html',
      default_icon: {
        16: 'icons/icon16.png',
        48: 'icons/icon48.png',
        128: 'icons/icon128.png',
      },
    },
    commands: {
      'capture-visible': {
        suggested_key: {
          default: 'Alt+Shift+V',
        },
        description: 'Capture visible area with PinMark',
      },
      'capture-full-page': {
        suggested_key: {
          default: 'Alt+Shift+F',
        },
        description: 'Capture full scrolling page with PinMark',
      },
    },
    content_security_policy: {
      extension_pages: "script-src 'self'; object-src 'self'",
    },
  };

  if (target === 'firefox') {
    return {
      ...base,
      background: {
        scripts: ['background.js'],
      },
      browser_specific_settings: {
        gecko: {
          id: 'pinmark@omprasanna.github.io',
          strict_min_version: '142.0',
          data_collection_permissions: {
            required: ['none'],
          },
        },
      },
    };
  }

  return {
    ...base,
    background: {
      service_worker: 'background.js',
    },
  };
}
