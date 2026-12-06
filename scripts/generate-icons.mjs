import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZES = [16, 48, 128];
const OUT_DIR = path.resolve(process.cwd(), 'public', 'icons');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Signed distance to a rounded box centered at (0, 0) with half-extents (bx, by) and corner radius r.
 */
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * Check if normalized point (nx, ny) in [0, 1] x [0, 1] is inside the PinMark pin glyph.
 */
function sampleIconPixel(nx, ny) {
  // Background rounded square
  const bx = 0.46;
  const by = 0.46;
  const radius = 0.22;
  const bgDist = sdRoundedBox(nx - 0.5, ny - 0.5, bx, by, radius);
  if (bgDist > 0) {
    return [0, 0, 0, 0];
  }

  // Rich indigo -> violet diagonal gradient
  const gradT = clamp((nx * 0.65 + ny * 0.85) * 0.72, 0, 1);
  let r = lerp(79, 124, gradT);   // #4f46e5 -> #7c3aed
  let g = lerp(70, 58, gradT);
  let b = lerp(229, 237, gradT);

  // Subtle top-left glass sheen
  const sheen = clamp(1 - Math.hypot(nx - 0.28, ny - 0.22) * 1.6, 0, 1);
  r = lerp(r, 165, sheen * 0.22);
  g = lerp(g, 180, sheen * 0.22);
  b = lerp(b, 252, sheen * 0.22);

  // Pin geometry: circular head at (0.5, 0.40) radius 0.23 + smooth tapered tail down to (0.5, 0.83)
  const cx = 0.5;
  const cy = 0.40;
  const headR = 0.225;
  const tipY = 0.825;

  const dx = nx - cx;
  const dy = ny - cy;
  const distHead = Math.hypot(dx, dy);

  let inPin = distHead <= headR;
  if (!inPin && ny >= cy + 0.04 && ny <= tipY) {
    // Tangent cone from head down to rounded tip
    const t = (ny - (cy + 0.04)) / (tipY - (cy + 0.04));
    const halfWidth = lerp(headR * 0.96, 0.028, Math.pow(t, 0.92));
    if (Math.abs(dx) <= halfWidth) {
      inPin = true;
    }
  }
  // Tiny rounded tip cap
  if (!inPin && Math.hypot(nx - cx, ny - (tipY - 0.015)) <= 0.028) {
    inPin = true;
  }

  if (inPin) {
    // Inner cutout dot at pin center
    const holeDist = Math.hypot(dx, dy);
    if (holeDist <= 0.095) {
      // Vibrant coral-red target dot (#f43f5e) with crisp dark-indigo ring
      if (holeDist <= 0.068) {
        return [244, 63, 94, 255];
      }
      return [67, 56, 202, 255];
    }
    return [255, 255, 255, 255];
  }

  // Subtle drop shadow under pin tip
  const shadowDist = Math.hypot((nx - 0.5) * 1.1, (ny - 0.855) * 3.8);
  if (shadowDist < 0.16) {
    const s = (1 - shadowDist / 0.16) * 0.32;
    r *= 1 - s;
    g *= 1 - s;
    b *= 1 - s;
  }

  return [r, g, b, 255];
}

export function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 4; // 4x4 supersampling for smooth edges at 16, 48, 128

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const nx = (x + (sx + 0.5) / samples) / size;
          const ny = (y + (sy + 0.5) / samples) / size;
          const [sr, sg, sb, sa] = sampleIconPixel(nx, ny);
          const alphaNorm = sa / 255;
          accR += sr * alphaNorm;
          accG += sg * alphaNorm;
          accB += sb * alphaNorm;
          accA += alphaNorm;
        }
      }

      const total = samples * samples;
      const outA = accA / total;
      const idx = (y * size + x) * 4;
      if (outA > 0) {
        rgba[idx] = Math.round(clamp(accR / accA, 0, 255));
        rgba[idx + 1] = Math.round(clamp(accG / accA, 0, 255));
        rgba[idx + 2] = Math.round(clamp(accB / accA, 0, 255));
        rgba[idx + 3] = Math.round(clamp(outA * 255, 0, 255));
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    }
  }

  return encodePng(size, size, rgba);
}

export function generateIcons() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const size of SIZES) {
    const png = renderIcon(size);
    const outPath = path.join(OUT_DIR, `icon${size}.png`);
    fs.writeFileSync(outPath, png);
    console.log(`Generated ${path.relative(process.cwd(), outPath)} (${size}x${size}, ${png.length} bytes)`);
  }
}

// Run when invoked directly
if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('generate-icons.mjs')) {
  generateIcons();
}
