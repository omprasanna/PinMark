import fs from 'node:fs';
import path from 'node:path';
import archiver from 'archiver';
import { runBuild } from './build.mjs';
import { EXTENSION_VERSION } from './generate-manifests.mjs';

const ROOT = process.cwd();
const RELEASE_DIR = path.resolve(ROOT, 'release');

function zipDirectory(sourceDir, outZipPath) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outZipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => resolve(archive.pointer()));
    archive.on('error', reject);
    archive.pipe(output);
    archive.directory(sourceDir, false);
    archive.finalize();
  });
}

function zipSourceArchive(outZipPath) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(outZipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => resolve(archive.pointer()));
    archive.on('error', reject);
    archive.pipe(output);

    const includeFiles = [
      'package.json',
      'package-lock.json',
      'tsconfig.json',
      'vite.config.ts',
      'vitest.config.ts',
      'popup.html',
      'editor.html',
      'README.md',
      'LICENSE',
      'PRIVACY.md',
    ];
    for (const rel of includeFiles) {
      const full = path.join(ROOT, rel);
      if (fs.existsSync(full)) {
        archive.file(full, { name: rel });
      }
    }

    const includeDirs = ['src', 'scripts', 'public'];
    for (const dir of includeDirs) {
      const full = path.join(ROOT, dir);
      if (fs.existsSync(full)) {
        archive.directory(full, dir);
      }
    }

    archive.finalize();
  });
}

async function main() {
  await runBuild();
  fs.rmSync(RELEASE_DIR, { recursive: true, force: true });
  fs.mkdirSync(RELEASE_DIR, { recursive: true });

  const v = EXTENSION_VERSION;
  const chromiumZip = path.join(RELEASE_DIR, `pinmark-chromium-v${v}.zip`);
  const firefoxZip = path.join(RELEASE_DIR, `pinmark-firefox-v${v}.zip`);
  const sourceZip = path.join(RELEASE_DIR, `pinmark-source-v${v}.zip`);

  const cBytes = await zipDirectory(path.join(ROOT, 'dist', 'chromium'), chromiumZip);
  const fBytes = await zipDirectory(path.join(ROOT, 'dist', 'firefox'), firefoxZip);
  const sBytes = await zipSourceArchive(sourceZip);

  console.log(`Packaged ${path.basename(chromiumZip)} (${(cBytes / 1024).toFixed(1)} KB)`);
  console.log(`Packaged ${path.basename(firefoxZip)} (${(fBytes / 1024).toFixed(1)} KB)`);
  console.log(`Packaged ${path.basename(sourceZip)} (${(sBytes / 1024).toFixed(1)} KB) — for Firefox AMO source review`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
