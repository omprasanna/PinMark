import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { build } from 'vite';
import { buildManifest } from './generate-manifests.mjs';
import { generateIcons } from './generate-icons.mjs';

const ROOT = process.cwd();
const DIST = path.resolve(ROOT, 'dist');
const PAGES_TMP = path.resolve(DIST, '.pages');
const SCRIPTS_TMP = path.resolve(DIST, '.scripts');
const ICONS_SRC = path.resolve(ROOT, 'public', 'icons');
const TARGETS = ['chromium', 'firefox'];

function ensureIcons() {
  const required = ['icon16.png', 'icon48.png', 'icon128.png'];
  const missing = required.some((f) => !fs.existsSync(path.join(ICONS_SRC, f)));
  if (missing) {
    generateIcons();
  }
}

function runTypecheck() {
  const tscBin = path.resolve(
    ROOT,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsc.cmd' : 'tsc',
  );
  console.log('Running TypeScript check...');
  if (process.platform === 'win32') {
    execFileSync('cmd.exe', ['/c', tscBin, '--noEmit'], { stdio: 'inherit', cwd: ROOT });
  } else {
    execFileSync(tscBin, ['--noEmit'], { stdio: 'inherit', cwd: ROOT });
  }
}

async function buildPages() {
  console.log('Building popup.html and editor.html...');
  await build({
    configFile: path.resolve(ROOT, 'vite.config.ts'),
  });
}

async function buildIifeScript(entryRel, outFileName, globalName) {
  console.log(`Bundling ${outFileName} (self-contained IIFE)...`);
  await build({
    configFile: false,
    publicDir: false,
    build: {
      outDir: SCRIPTS_TMP,
      emptyOutDir: false,
      target: 'es2022',
      sourcemap: false,
      minify: 'esbuild',
      lib: {
        entry: path.resolve(ROOT, entryRel),
        name: globalName,
        formats: ['iife'],
        fileName: () => outFileName,
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
  });
}

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function verifyTarget(targetDir, target) {
  const mustExist = [
    'manifest.json',
    'popup.html',
    'editor.html',
    'background.js',
    'content.js',
    'icons/icon16.png',
    'icons/icon48.png',
    'icons/icon128.png',
  ];
  for (const rel of mustExist) {
    const full = path.join(targetDir, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`[${target}] Missing required build output: ${rel}`);
    }
  }

  // Verify content.js has no top-level ES module import statements
  const contentCode = fs.readFileSync(path.join(targetDir, 'content.js'), 'utf8');
  if (/^\s*import\s+/m.test(contentCode)) {
    throw new Error(`[${target}] content.js contains an ES module import statement!`);
  }

  // Enforce Edge / Chrome store 132-character manifest description limit
  const manifest = JSON.parse(fs.readFileSync(path.join(targetDir, 'manifest.json'), 'utf8'));
  if ((manifest.description || '').length > 132) {
    throw new Error(
      `[${target}] manifest.json description is ${manifest.description.length} chars (max 132).`,
    );
  }
}

export async function runBuild() {
  ensureIcons();
  runTypecheck();

  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  await buildPages();
  await buildIifeScript('src/background/index.ts', 'background.js', 'PinMarkBackground');
  await buildIifeScript('src/content/index.ts', 'content.js', 'PinMarkContent');

  for (const target of TARGETS) {
    const outDir = path.join(DIST, target);
    copyDirRecursive(PAGES_TMP, outDir);
    fs.copyFileSync(path.join(SCRIPTS_TMP, 'background.js'), path.join(outDir, 'background.js'));
    fs.copyFileSync(path.join(SCRIPTS_TMP, 'content.js'), path.join(outDir, 'content.js'));
    copyDirRecursive(ICONS_SRC, path.join(outDir, 'icons'));

    const manifest = buildManifest(target);
    fs.writeFileSync(
      path.join(outDir, 'manifest.json'),
      JSON.stringify(manifest, null, 2) + '\n',
      'utf8',
    );
    verifyTarget(outDir, target);
    console.log(`Built dist/${target}/ successfully.`);
  }

  fs.rmSync(PAGES_TMP, { recursive: true, force: true });
  fs.rmSync(SCRIPTS_TMP, { recursive: true, force: true });
  console.log('All PinMark browser targets built and verified.');
}

if (process.argv[1]?.endsWith('build.mjs')) {
  runBuild().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
