import type {
  Annotation,
  ArrowAnnotation,
  BlurAnnotation,
  FreehandAnnotation,
  PinAnnotation,
  RectAnnotation,
  TextAnnotation,
} from '../types/pinmark';
import {
  estimateTextBounds,
  getAnnotationHandles,
  normalizeRect,
} from './annotationReducer';

export interface RenderOptions {
  selectedId?: string | null;
  pulsingPinId?: string | null;
  pulseProgress?: number; // 0..1
  showSelectionHandles?: boolean;
  viewportScale?: number;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Pixelates a rectangular region directly from the base screenshot source so sensitive data
 * is irreversibly masked both in the editor preview and exported PNG/PDF files.
 */
function drawBlurRedaction(
  ctx: CanvasRenderingContext2D,
  baseImage: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  ann: BlurAnnotation,
  imgWidth: number,
  imgHeight: number,
) {
  const r = normalizeRect(ann.x, ann.y, ann.width, ann.height);
  const sx = Math.max(0, Math.floor(r.x));
  const sy = Math.max(0, Math.floor(r.y));
  const sw = Math.min(imgWidth - sx, Math.ceil(r.width));
  const sh = Math.min(imgHeight - sy, Math.ceil(r.height));
  if (sw <= 1 || sh <= 1) return;

  const block = Math.max(8, ann.pixelSize || 14);
  const smallW = Math.max(1, Math.ceil(sw / block));
  const smallH = Math.max(1, Math.ceil(sh / block));

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = smallW;
  tempCanvas.height = smallH;
  const tctx = tempCanvas.getContext('2d');
  if (!tctx) return;

  tctx.imageSmoothingEnabled = true;
  tctx.drawImage(baseImage, sx, sy, sw, sh, 0, 0, smallW, smallH);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tempCanvas, 0, 0, smallW, smallH, sx, sy, sw, sh);

  // Subtle dark translucent scrim + border so redaction block looks intentional
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.fillRect(sx, sy, sw, sh);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.65)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(sx + 0.75, sy + 0.75, Math.max(0, sw - 1.5), Math.max(0, sh - 1.5));
  ctx.restore();
}

function drawRect(ctx: CanvasRenderingContext2D, ann: RectAnnotation) {
  const r = normalizeRect(ann.x, ann.y, ann.width, ann.height);
  ctx.save();
  ctx.strokeStyle = ann.color;
  ctx.lineWidth = ann.strokeWidth;
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.28)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;
  ctx.strokeRect(r.x, r.y, r.width, r.height);
  ctx.restore();
}

function drawArrow(ctx: CanvasRenderingContext2D, ann: ArrowAnnotation) {
  const dx = ann.x2 - ann.x1;
  const dy = ann.y2 - ann.y1;
  const length = Math.hypot(dx, dy);
  if (length < 2) return;

  const angle = Math.atan2(dy, dx);
  const headLen = Math.max(12, ann.strokeWidth * 3.8);
  const headAngle = Math.PI / 6.5;

  // Shorten shaft slightly so stroke cap doesn't poke past the crisp arrow tip
  const shaftEndX = ann.x2 - Math.cos(angle) * (headLen * 0.72);
  const shaftEndY = ann.y2 - Math.sin(angle) * (headLen * 0.72);

  ctx.save();
  ctx.strokeStyle = ann.color;
  ctx.fillStyle = ann.color;
  ctx.lineWidth = ann.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.32)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;

  ctx.beginPath();
  ctx.moveTo(ann.x1, ann.y1);
  ctx.lineTo(shaftEndX, shaftEndY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(ann.x2, ann.y2);
  ctx.lineTo(
    ann.x2 - headLen * Math.cos(angle - headAngle),
    ann.y2 - headLen * Math.sin(angle - headAngle),
  );
  ctx.lineTo(
    ann.x2 - headLen * Math.cos(angle + headAngle),
    ann.y2 - headLen * Math.sin(angle + headAngle),
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFreehand(ctx: CanvasRenderingContext2D, ann: FreehandAnnotation) {
  if (ann.points.length < 2) return;
  ctx.save();
  ctx.strokeStyle = ann.color;
  ctx.lineWidth = ann.strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.25)';
  ctx.shadowBlur = 3;

  ctx.beginPath();
  ctx.moveTo(ann.points[0].x, ann.points[0].y);
  for (let i = 1; i < ann.points.length - 1; i++) {
    const midX = (ann.points[i].x + ann.points[i + 1].x) / 2;
    const midY = (ann.points[i].y + ann.points[i + 1].y) / 2;
    ctx.quadraticCurveTo(ann.points[i].x, ann.points[i].y, midX, midY);
  }
  const last = ann.points[ann.points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

function drawTextLabel(ctx: CanvasRenderingContext2D, ann: TextAnnotation) {
  const fontSize = Math.max(12, ann.fontSize || 18);
  const lines = (ann.text || '').split('\n');
  if (lines.length === 0 || (lines.length === 1 && !lines[0])) return;

  ctx.save();
  ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
  ctx.textBaseline = 'top';

  const padX = 10;
  const padY = 6;
  const lineHeight = fontSize * 1.3;
  const maxWidth = Math.max(
    24,
    ...lines.map((line) => ctx.measureText(line).width),
  );
  const boxW = maxWidth + padX * 2;
  const boxH = lines.length * lineHeight + padY * 2;

  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  drawRoundedRectPath(ctx, ann.x, ann.y, boxW, boxH, 7);
  ctx.fillStyle = ann.color;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  lines.forEach((line, idx) => {
    ctx.fillText(line, ann.x + padX, ann.y + padY + idx * lineHeight);
  });
  ctx.restore();
}

function drawPin(
  ctx: CanvasRenderingContext2D,
  ann: PinAnnotation,
  isSelected: boolean,
  pulseProgress?: number,
) {
  const radius = 16;

  ctx.save();
  // Animated pulse ring when focusing pin from sidebar
  if (typeof pulseProgress === 'number' && pulseProgress > 0 && pulseProgress < 1) {
    const ringRadius = radius + 24 * pulseProgress;
    const alpha = Math.max(0, 1 - pulseProgress);
    ctx.beginPath();
    ctx.arc(ann.x, ann.y, ringRadius, 0, Math.PI * 2);
    ctx.strokeStyle = ann.color;
    ctx.globalAlpha = alpha * 0.85;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Outer selection halo
  if (isSelected) {
    ctx.beginPath();
    ctx.arc(ann.x, ann.y, radius + 5, 0, Math.PI * 2);
    ctx.strokeStyle = '#6366f1';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Main pin badge with shadow & crisp white ring
  ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;

  ctx.beginPath();
  ctx.arc(ann.x, ann.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = ann.color;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 14px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(ann.number), ann.x, ann.y + 0.5);
  ctx.restore();
}

function drawSelectionOverlay(
  ctx: CanvasRenderingContext2D,
  ann: Annotation,
  viewportScale: number,
) {
  const inv = 1 / Math.max(0.25, viewportScale);
  ctx.save();
  ctx.strokeStyle = '#6366f1';
  ctx.lineWidth = 1.75 * inv;
  ctx.setLineDash([5 * inv, 4 * inv]);

  if (ann.type === 'rect' || ann.type === 'blur') {
    const r = normalizeRect(ann.x, ann.y, ann.width, ann.height);
    ctx.strokeRect(r.x - 2 * inv, r.y - 2 * inv, r.width + 4 * inv, r.height + 4 * inv);
  } else if (ann.type === 'text') {
    const b = estimateTextBounds(ann.text, ann.fontSize);
    ctx.strokeRect(ann.x - 3 * inv, ann.y - 3 * inv, b.width + 6 * inv, b.height + 6 * inv);
  } else if (ann.type === 'freehand' && ann.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of ann.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    ctx.strokeRect(minX - 6 * inv, minY - 6 * inv, maxX - minX + 12 * inv, maxY - minY + 12 * inv);
  }

  // Draw resize / endpoint handles
  const handles = getAnnotationHandles(ann);
  if (handles.length > 0) {
    ctx.setLineDash([]);
    const hr = 5.5 * inv;
    for (const h of handles) {
      ctx.beginPath();
      ctx.arc(h.x, h.y, hr, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#4f46e5';
      ctx.lineWidth = 2 * inv;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/**
 * Renders the base screenshot + blur redactions + all vector annotations onto target canvas context.
 */
export function renderAnnotatedCanvas(
  ctx: CanvasRenderingContext2D,
  baseImage: HTMLImageElement | HTMLCanvasElement,
  annotations: Annotation[],
  options: RenderOptions = {},
) {
  const width = baseImage instanceof HTMLImageElement ? baseImage.naturalWidth : baseImage.width;
  const height = baseImage instanceof HTMLImageElement ? baseImage.naturalHeight : baseImage.height;

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(baseImage, 0, 0, width, height);

  // 1. Apply blur/redaction layers first so vector callouts drawn over them stay crisp
  for (const ann of annotations) {
    if (ann.type === 'blur') {
      drawBlurRedaction(ctx, baseImage, ann, width, height);
    }
  }

  // 2. Draw non-pin vector annotations
  for (const ann of annotations) {
    switch (ann.type) {
      case 'rect':
        drawRect(ctx, ann);
        break;
      case 'arrow':
        drawArrow(ctx, ann);
        break;
      case 'freehand':
        drawFreehand(ctx, ann);
        break;
      case 'text':
        drawTextLabel(ctx, ann);
        break;
      default:
        break;
    }
  }

  // 3. Draw numbered pins on top so issue badges are always clearly readable
  for (const ann of annotations) {
    if (ann.type === 'pin') {
      const isSelected = Boolean(options.showSelectionHandles && options.selectedId === ann.id);
      const pulse = options.pulsingPinId === ann.id ? options.pulseProgress : undefined;
      drawPin(ctx, ann, isSelected, pulse);
    }
  }

  // 4. Selection bounding box & resize handles (interactive editor only)
  if (options.showSelectionHandles && options.selectedId) {
    const selected = annotations.find((a) => a.id === options.selectedId);
    if (selected && selected.type !== 'pin') {
      drawSelectionOverlay(ctx, selected, options.viewportScale ?? 1);
    }
  }
}

export async function renderToPngBlob(
  baseImage: HTMLImageElement | HTMLCanvasElement,
  annotations: Annotation[],
): Promise<Blob> {
  const width = baseImage instanceof HTMLImageElement ? baseImage.naturalWidth : baseImage.width;
  const height = baseImage instanceof HTMLImageElement ? baseImage.naturalHeight : baseImage.height;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to acquire 2D canvas context for PNG export.');

  renderAnnotatedCanvas(ctx, baseImage, annotations, { showSelectionHandles: false });

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Failed to encode annotated PNG.'));
      else resolve(blob);
    }, 'image/png');
  });
}

/**
 * Generates a cropped JPEG thumbnail centered around a specific pin (from the rendered annotated canvas)
 * for embedding in the PDF bug report.
 */
export function generatePinThumbnailDataUrl(
  annotatedCanvas: HTMLCanvasElement,
  pin: PinAnnotation,
  cropSize: number = 220,
  outputSize: number = 140,
): string {
  const half = cropSize / 2;
  const maxX = Math.max(0, annotatedCanvas.width - cropSize);
  const maxY = Math.max(0, annotatedCanvas.height - cropSize);
  const sx = Math.max(0, Math.min(maxX, Math.round(pin.x - half)));
  const sy = Math.max(0, Math.min(maxY, Math.round(pin.y - half)));
  const sw = Math.min(cropSize, annotatedCanvas.width - sx);
  const sh = Math.min(cropSize, annotatedCanvas.height - sy);

  const thumb = document.createElement('canvas');
  thumb.width = outputSize;
  thumb.height = outputSize;
  const tctx = thumb.getContext('2d');
  if (!tctx) return '';

  tctx.fillStyle = '#0f172a';
  tctx.fillRect(0, 0, outputSize, outputSize);
  tctx.drawImage(annotatedCanvas, sx, sy, sw, sh, 0, 0, outputSize, outputSize);
  return thumb.toDataURL('image/jpeg', 0.86);
}
