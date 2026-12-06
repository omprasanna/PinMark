import type { PageGeometry, RegionSelection } from '../types/pinmark';

export const DEFAULT_MAX_PHYSICAL_HEIGHT = 15000;
export const MIN_CAPTURE_INTERVAL_MS = 550;

export interface ScrollSlice {
  index: number;
  /** CSS scrollTop to jump the page to before capturing */
  scrollY: number;
  /** Vertical source offset inside the captured viewport PNG (in CSS px) */
  cropTopCss: number;
  /** Vertical height to copy from the captured viewport PNG (in CSS px) */
  sliceHeightCss: number;
  /** Destination Y inside the final stitched canvas (in CSS px) */
  destYCss: number;
}

export interface ScrollCapturePlan {
  slices: ScrollSlice[];
  totalCssWidth: number;
  totalCssHeight: number;
  physicalWidth: number;
  physicalHeight: number;
  devicePixelRatio: number;
  truncated: boolean;
  originalCssHeight: number;
  maxCssHeight: number;
}

/**
 * Compute deterministic scroll offsets and exact final-slice cropping for full-page stitching.
 * Caps final physical canvas height at `maxPhysicalHeight` (default 15,000px) so HiDPI displays
 * never exceed Chromium/Firefox GPU canvas limits (~16,384px).
 */
export function computeScrollPlan(
  geometry: PageGeometry,
  maxPhysicalHeight: number = DEFAULT_MAX_PHYSICAL_HEIGHT,
): ScrollCapturePlan {
  const dpr = Math.max(0.5, geometry.devicePixelRatio || 1);
  const viewportWidth = Math.max(1, Math.round(geometry.innerWidth));
  const viewportHeight = Math.max(1, Math.round(geometry.innerHeight));
  const originalCssHeight = Math.max(viewportHeight, Math.round(geometry.scrollHeight));

  const maxCssHeight = Math.max(viewportHeight, Math.floor(maxPhysicalHeight / dpr));
  const truncated = originalCssHeight > maxCssHeight;
  const targetCssHeight = Math.min(originalCssHeight, maxCssHeight);

  const slices: ScrollSlice[] = [];

  if (targetCssHeight <= viewportHeight) {
    slices.push({
      index: 0,
      scrollY: 0,
      cropTopCss: 0,
      sliceHeightCss: targetCssHeight,
      destYCss: 0,
    });
  } else {
    let destY = 0;
    let index = 0;
    const maxScrollableY = Math.max(0, originalCssHeight - viewportHeight);

    while (destY < targetCssHeight) {
      const remaining = targetCssHeight - destY;
      if (remaining >= viewportHeight) {
        const scrollY = Math.min(destY, maxScrollableY);
        const cropTopCss = destY - scrollY;
        const sliceHeightCss = viewportHeight - cropTopCss;
        slices.push({
          index,
          scrollY,
          cropTopCss,
          sliceHeightCss,
          destYCss: destY,
        });
        destY += sliceHeightCss;
      } else {
        // Final partial slice: scroll down as far as possible up to targetCssHeight - viewportHeight
        // so the bottom of the frame aligns cleanly, then crop out the overlapped top portion.
        const desiredScrollY = Math.max(0, targetCssHeight - viewportHeight);
        const scrollY = Math.min(desiredScrollY, maxScrollableY);
        const cropTopCss = Math.max(0, destY - scrollY);
        const sliceHeightCss = Math.min(remaining, viewportHeight - cropTopCss);
        slices.push({
          index,
          scrollY,
          cropTopCss,
          sliceHeightCss,
          destYCss: destY,
        });
        destY += sliceHeightCss;
      }
      index += 1;
      if (index > 200) break; // defensive safety cap
    }
  }

  return {
    slices,
    totalCssWidth: viewportWidth,
    totalCssHeight: targetCssHeight,
    physicalWidth: Math.round(viewportWidth * dpr),
    physicalHeight: Math.round(targetCssHeight * dpr),
    devicePixelRatio: dpr,
    truncated,
    originalCssHeight,
    maxCssHeight,
  };
}

export interface PixelCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * Convert a CSS-pixel viewport selection rectangle into clamped physical bitmap coordinates.
 */
export function computeRegionCrop(
  region: RegionSelection,
  bitmapWidth: number,
  bitmapHeight: number,
): PixelCropRect {
  const dpr = Math.max(0.5, region.devicePixelRatio || 1);
  const rawX = Math.round(region.x * dpr);
  const rawY = Math.round(region.y * dpr);
  const rawW = Math.round(region.width * dpr);
  const rawH = Math.round(region.height * dpr);

  const sx = Math.max(0, Math.min(bitmapWidth - 1, rawX));
  const sy = Math.max(0, Math.min(bitmapHeight - 1, rawY));
  const sw = Math.max(1, Math.min(bitmapWidth - sx, rawW));
  const sh = Math.max(1, Math.min(bitmapHeight - sy, rawH));

  return { sx, sy, sw, sh };
}

/**
 * Compute remaining wait time (ms) to guarantee `minIntervalMs` spacing between captureVisibleTab calls.
 */
export function computeThrottleDelayMs(
  lastCaptureTimestampMs: number,
  nowMs: number,
  minIntervalMs: number = MIN_CAPTURE_INTERVAL_MS,
): number {
  if (lastCaptureTimestampMs <= 0) return 0;
  const elapsed = nowMs - lastCaptureTimestampMs;
  return Math.max(0, minIntervalMs - elapsed);
}
