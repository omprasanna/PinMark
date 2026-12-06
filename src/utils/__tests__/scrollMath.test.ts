import { describe, expect, it } from 'vitest';
import {
  computeRegionCrop,
  computeScrollPlan,
  computeThrottleDelayMs,
  DEFAULT_MAX_PHYSICAL_HEIGHT,
  MIN_CAPTURE_INTERVAL_MS,
} from '../scrollMath';

describe('scrollMath', () => {
  it('produces a single slice when page fits inside viewport', () => {
    const plan = computeScrollPlan({
      scrollWidth: 1280,
      scrollHeight: 720,
      innerWidth: 1280,
      innerHeight: 800,
      devicePixelRatio: 1,
      originalScrollX: 0,
      originalScrollY: 0,
    });

    expect(plan.truncated).toBe(false);
    expect(plan.slices).toHaveLength(1);
    expect(plan.slices[0]).toEqual({
      index: 0,
      scrollY: 0,
      cropTopCss: 0,
      sliceHeightCss: 800,
      destYCss: 0,
    });
  });

  it('calculates exact partial final-slice overlap crop without gaps or duplication', () => {
    const plan = computeScrollPlan({
      scrollWidth: 1200,
      scrollHeight: 2150,
      innerWidth: 1200,
      innerHeight: 800,
      devicePixelRatio: 1,
      originalScrollX: 0,
      originalScrollY: 0,
    });

    expect(plan.truncated).toBe(false);
    expect(plan.slices).toHaveLength(3);

    // Frame 0: 0..800
    expect(plan.slices[0]).toEqual({
      index: 0,
      scrollY: 0,
      cropTopCss: 0,
      sliceHeightCss: 800,
      destYCss: 0,
    });
    // Frame 1: 800..1600
    expect(plan.slices[1]).toEqual({
      index: 1,
      scrollY: 800,
      cropTopCss: 0,
      sliceHeightCss: 800,
      destYCss: 800,
    });
    // Frame 2: scrolls to 2150 - 800 = 1350, crops top 250px overlap, draws remaining 550px at y=1600
    expect(plan.slices[2]).toEqual({
      index: 2,
      scrollY: 1350,
      cropTopCss: 250,
      sliceHeightCss: 550,
      destYCss: 1600,
    });

    const totalDrawnHeight = plan.slices.reduce((acc, s) => acc + s.sliceHeightCss, 0);
    expect(totalDrawnHeight).toBe(2150);
  });

  it('caps physical height cleanly on HiDPI displays to avoid canvas crashes', () => {
    const plan = computeScrollPlan(
      {
        scrollWidth: 1440,
        scrollHeight: 20000,
        innerWidth: 1440,
        innerHeight: 900,
        devicePixelRatio: 2,
        originalScrollX: 0,
        originalScrollY: 0,
      },
      DEFAULT_MAX_PHYSICAL_HEIGHT,
    );

    expect(plan.truncated).toBe(true);
    expect(plan.maxCssHeight).toBe(7500);
    expect(plan.totalCssHeight).toBe(7500);
    expect(plan.physicalHeight).toBeLessThanOrEqual(DEFAULT_MAX_PHYSICAL_HEIGHT);

    const totalDrawn = plan.slices.reduce((sum, s) => sum + s.sliceHeightCss, 0);
    expect(totalDrawn).toBe(7500);
  });

  it('scales and clamps region selection coordinates inside physical bitmap bounds', () => {
    const crop = computeRegionCrop(
      { x: 100, y: 50, width: 400, height: 300, devicePixelRatio: 1.5 },
      1920,
      1080,
    );
    expect(crop).toEqual({ sx: 150, sy: 75, sw: 600, sh: 450 });

    const clamped = computeRegionCrop(
      { x: -20, y: 900, width: 5000, height: 1000, devicePixelRatio: 1 },
      1280,
      1000,
    );
    expect(clamped).toEqual({ sx: 0, sy: 900, sw: 1280, sh: 100 });
  });

  it('enforces >= 550ms rate-limit throttling between captures', () => {
    expect(computeThrottleDelayMs(0, 1000)).toBe(0);
    expect(computeThrottleDelayMs(1000, 1200)).toBe(MIN_CAPTURE_INTERVAL_MS - 200);
    expect(computeThrottleDelayMs(1000, 1600)).toBe(0);
  });
});
