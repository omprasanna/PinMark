import { describe, expect, it } from 'vitest';
import type { ArrowAnnotation, PinAnnotation, RectAnnotation } from '../../types/pinmark';
import {
  annotationHistoryReducer,
  createInitialHistoryState,
  hitTestAnnotation,
  hitTestHandle,
  moveAnnotation,
  resizeAnnotation,
} from '../annotationReducer';

const makePin = (id: string, number: number, x = 100, y = 100): PinAnnotation => ({
  id,
  type: 'pin',
  number,
  x,
  y,
  color: '#ef4444',
  strokeWidth: 4,
  title: `Pin ${id}`,
  description: '',
  severity: 'major',
});

describe('annotationReducer & vector geometry', () => {
  it('supports add, delete with automatic pin renumbering, undo, redo, and future branch reset', () => {
    let state = createInitialHistoryState([]);
    state = annotationHistoryReducer(state, { type: 'ADD', annotation: makePin('a', 1, 50, 50) });
    state = annotationHistoryReducer(state, { type: 'ADD', annotation: makePin('b', 2, 150, 50) });
    state = annotationHistoryReducer(state, { type: 'ADD', annotation: makePin('c', 3, 250, 50) });

    expect(state.present.map((x) => (x.type === 'pin' ? x.number : 0))).toEqual([1, 2, 3]);

    // Delete middle pin 'b' -> remaining pins renumber cleanly to 1, 2
    state = annotationHistoryReducer(state, { type: 'DELETE', id: 'b' });
    expect(state.present.map((x) => x.id)).toEqual(['a', 'c']);
    expect(state.present.map((x) => (x.type === 'pin' ? x.number : 0))).toEqual([1, 2]);

    // Undo restores all 3 pins with numbers 1, 2, 3
    state = annotationHistoryReducer(state, { type: 'UNDO' });
    expect(state.present.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(state.present.map((x) => (x.type === 'pin' ? x.number : 0))).toEqual([1, 2, 3]);
    expect(state.future).toHaveLength(1);

    // Redo re-applies delete
    state = annotationHistoryReducer(state, { type: 'REDO' });
    expect(state.present.map((x) => x.id)).toEqual(['a', 'c']);

    // Undo again and make a new edit -> clears redo future branch
    state = annotationHistoryReducer(state, { type: 'UNDO' });
    state = annotationHistoryReducer(state, { type: 'ADD', annotation: makePin('d', 4, 300, 50) });
    expect(state.future).toHaveLength(0);
    expect(state.present).toHaveLength(4);
  });

  it('hit-tests, moves, and resizes rectangles and arrow endpoints accurately', () => {
    const rect: RectAnnotation = {
      id: 'r1',
      type: 'rect',
      x: 100,
      y: 100,
      width: 200,
      height: 120,
      color: '#3b82f6',
      strokeWidth: 4,
    };
    const arrow: ArrowAnnotation = {
      id: 'arr1',
      type: 'arrow',
      x1: 20,
      y1: 20,
      x2: 120,
      y2: 20,
      color: '#ef4444',
      strokeWidth: 4,
    };

    // Hit rect border, not empty interior
    expect(hitTestAnnotation([rect], 100, 160)?.id).toBe('r1');
    expect(hitTestAnnotation([rect], 200, 160)).toBeNull();

    // Hit SE handle and resize rect
    expect(hitTestHandle(rect, 300, 220)).toBe('se');
    const resized = resizeAnnotation(rect, 'se', 360, 280) as RectAnnotation;
    expect(resized.width).toBe(260);
    expect(resized.height).toBe(180);

    // Dragging SE handle past left/top clamps cleanly to minSize without flipping x/y
    const clamped = resizeAnnotation(rect, 'se', 20, 10) as RectAnnotation;
    expect(clamped.x).toBe(100);
    expect(clamped.y).toBe(100);
    expect(clamped.width).toBe(12);
    expect(clamped.height).toBe(12);

    // Hit arrow endpoint and drag
    expect(hitTestHandle(arrow, 120, 20)).toBe('arrow-end');
    const updatedArrow = resizeAnnotation(arrow, 'arrow-end', 220, 80) as ArrowAnnotation;
    expect(updatedArrow.x2).toBe(220);
    expect(updatedArrow.y2).toBe(80);

    // Move arrow
    const movedArrow = moveAnnotation(arrow, 10, 15) as ArrowAnnotation;
    expect(movedArrow).toMatchObject({ x1: 30, y1: 35, x2: 130, y2: 35 });
  });
});
