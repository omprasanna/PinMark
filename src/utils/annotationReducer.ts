import type {
  Annotation,
  ArrowAnnotation,
  BlurAnnotation,
  PinAnnotation,
  RectAnnotation,
} from '../types/pinmark';

export const MAX_HISTORY_STEPS = 80;

export interface AnnotationHistoryState {
  past: Annotation[][];
  present: Annotation[];
  future: Annotation[][];
}

export type AnnotationAction =
  | { type: 'LOAD'; annotations: Annotation[] }
  | { type: 'ADD'; annotation: Annotation }
  | { type: 'UPDATE'; id: string; updater: (prev: Annotation) => Annotation; recordHistory?: boolean }
  | { type: 'COMMIT_SNAPSHOT'; previous: Annotation[] }
  | { type: 'DELETE'; id: string }
  | { type: 'CLEAR_ALL' }
  | { type: 'UNDO' }
  | { type: 'REDO' };

export function createInitialHistoryState(initial: Annotation[] = []): AnnotationHistoryState {
  return {
    past: [],
    present: renumberPins(initial),
    future: [],
  };
}

export function renumberPins(annotations: Annotation[]): Annotation[] {
  let pinNum = 1;
  return annotations.map((ann) => {
    if (ann.type === 'pin') {
      const next: PinAnnotation = { ...ann, number: pinNum };
      pinNum += 1;
      return next;
    }
    return ann;
  });
}

export function getNextPinNumber(annotations: Annotation[]): number {
  let max = 0;
  for (const ann of annotations) {
    if (ann.type === 'pin' && ann.number > max) {
      max = ann.number;
    }
  }
  return max + 1;
}

function pushPast(past: Annotation[][], snapshot: Annotation[]): Annotation[][] {
  const next = [...past, snapshot];
  return next.length > MAX_HISTORY_STEPS ? next.slice(next.length - MAX_HISTORY_STEPS) : next;
}

export function annotationHistoryReducer(
  state: AnnotationHistoryState,
  action: AnnotationAction,
): AnnotationHistoryState {
  switch (action.type) {
    case 'LOAD':
      return {
        past: [],
        present: renumberPins(action.annotations),
        future: [],
      };

    case 'ADD': {
      const nextPresent = renumberPins([...state.present, action.annotation]);
      return {
        past: pushPast(state.past, state.present),
        present: nextPresent,
        future: [],
      };
    }

    case 'UPDATE': {
      let changed = false;
      const mapped = state.present.map((item) => {
        if (item.id !== action.id) return item;
        changed = true;
        return action.updater(item);
      });
      if (!changed) return state;
      const nextPresent = renumberPins(mapped);
      if (action.recordHistory === false) {
        return {
          ...state,
          present: nextPresent,
        };
      }
      return {
        past: pushPast(state.past, state.present),
        present: nextPresent,
        future: [],
      };
    }

    case 'COMMIT_SNAPSHOT':
      return {
        past: pushPast(state.past, action.previous),
        present: state.present,
        future: [],
      };

    case 'DELETE': {
      const filtered = state.present.filter((item) => item.id !== action.id);
      if (filtered.length === state.present.length) return state;
      return {
        past: pushPast(state.past, state.present),
        present: renumberPins(filtered),
        future: [],
      };
    }

    case 'CLEAR_ALL': {
      if (state.present.length === 0) return state;
      return {
        past: pushPast(state.past, state.present),
        present: [],
        future: [],
      };
    }

    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        past: state.past.slice(0, -1),
        present: renumberPins(previous),
        future: [state.present, ...state.future],
      };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const [next, ...restFuture] = state.future;
      return {
        past: pushPast(state.past, state.present),
        present: renumberPins(next),
        future: restFuture,
      };
    }

    default:
      return state;
  }
}

export type HandleKind =
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w'
  | 'arrow-start'
  | 'arrow-end';

export interface HandleDescriptor {
  kind: HandleKind;
  x: number;
  y: number;
}

export function normalizeRect(x: number, y: number, width: number, height: number) {
  const nx = width < 0 ? x + width : x;
  const ny = height < 0 ? y + height : y;
  return { x: nx, y: ny, width: Math.abs(width), height: Math.abs(height) };
}

export function getAnnotationHandles(ann: Annotation): HandleDescriptor[] {
  if (ann.type === 'rect' || ann.type === 'blur') {
    const r = normalizeRect(ann.x, ann.y, ann.width, ann.height);
    const mx = r.x + r.width / 2;
    const my = r.y + r.height / 2;
    return [
      { kind: 'nw', x: r.x, y: r.y },
      { kind: 'n', x: mx, y: r.y },
      { kind: 'ne', x: r.x + r.width, y: r.y },
      { kind: 'e', x: r.x + r.width, y: my },
      { kind: 'se', x: r.x + r.width, y: r.y + r.height },
      { kind: 's', x: mx, y: r.y + r.height },
      { kind: 'sw', x: r.x, y: r.y + r.height },
      { kind: 'w', x: r.x, y: my },
    ];
  }
  if (ann.type === 'arrow') {
    return [
      { kind: 'arrow-start', x: ann.x1, y: ann.y1 },
      { kind: 'arrow-end', x: ann.x2, y: ann.y2 },
    ];
  }
  return [];
}

export function hitTestHandle(
  ann: Annotation,
  px: number,
  py: number,
  tolerance: number = 10,
): HandleKind | null {
  for (const h of getAnnotationHandles(ann)) {
    if (Math.hypot(px - h.x, py - h.y) <= tolerance) {
      return h.kind;
    }
  }
  return null;
}

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export function estimateTextBounds(text: string, fontSize: number) {
  const lines = (text || 'Text').split('\n');
  const maxChars = Math.max(4, ...lines.map((l) => l.length));
  const width = maxChars * fontSize * 0.62 + 18;
  const height = lines.length * fontSize * 1.35 + 12;
  return { width, height };
}

/**
 * Returns the topmost annotation intersecting (px, py) in image coordinates.
 */
export function hitTestAnnotation(
  annotations: Annotation[],
  px: number,
  py: number,
  scale: number = 1,
): Annotation | null {
  const invScale = 1 / Math.max(0.2, scale);
  const tol = 10 * invScale;

  for (let i = annotations.length - 1; i >= 0; i--) {
    const ann = annotations[i];
    switch (ann.type) {
      case 'pin': {
        const radius = Math.max(16, 16 * invScale);
        if (Math.hypot(px - ann.x, py - ann.y) <= radius + 4 * invScale) {
          return ann;
        }
        break;
      }
      case 'rect': {
        const r = normalizeRect(ann.x, ann.y, ann.width, ann.height);
        const insideOuter =
          px >= r.x - tol &&
          px <= r.x + r.width + tol &&
          py >= r.y - tol &&
          py <= r.y + r.height + tol;
        const insideInner =
          r.width > tol * 2 &&
          r.height > tol * 2 &&
          px >= r.x + tol &&
          px <= r.x + r.width - tol &&
          py >= r.y + tol &&
          py <= r.y + r.height - tol;
        if (insideOuter && !insideInner) {
          return ann;
        }
        break;
      }
      case 'blur': {
        const r = normalizeRect(ann.x, ann.y, ann.width, ann.height);
        if (px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height) {
          return ann;
        }
        break;
      }
      case 'arrow': {
        if (pointToSegmentDist(px, py, ann.x1, ann.y1, ann.x2, ann.y2) <= Math.max(tol, ann.strokeWidth + 6)) {
          return ann;
        }
        break;
      }
      case 'freehand': {
        for (let j = 1; j < ann.points.length; j++) {
          const p0 = ann.points[j - 1];
          const p1 = ann.points[j];
          if (pointToSegmentDist(px, py, p0.x, p0.y, p1.x, p1.y) <= Math.max(tol, ann.strokeWidth + 6)) {
            return ann;
          }
        }
        break;
      }
      case 'text': {
        const bounds = estimateTextBounds(ann.text, ann.fontSize);
        if (
          px >= ann.x - 4 &&
          px <= ann.x + bounds.width + 4 &&
          py >= ann.y - 4 &&
          py <= ann.y + bounds.height + 4
        ) {
          return ann;
        }
        break;
      }
    }
  }
  return null;
}

export function moveAnnotation(ann: Annotation, dx: number, dy: number): Annotation {
  switch (ann.type) {
    case 'pin':
    case 'text':
      return { ...ann, x: ann.x + dx, y: ann.y + dy };
    case 'rect':
    case 'blur':
      return { ...ann, x: ann.x + dx, y: ann.y + dy };
    case 'arrow':
      return {
        ...ann,
        x1: ann.x1 + dx,
        y1: ann.y1 + dy,
        x2: ann.x2 + dx,
        y2: ann.y2 + dy,
      };
    case 'freehand':
      return {
        ...ann,
        points: ann.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      };
  }
}

export function resizeAnnotation(
  ann: Annotation,
  handle: HandleKind,
  targetX: number,
  targetY: number,
): Annotation {
  if (ann.type === 'arrow') {
    const next: ArrowAnnotation =
      handle === 'arrow-start'
        ? { ...ann, x1: targetX, y1: targetY }
        : { ...ann, x2: targetX, y2: targetY };
    return next;
  }

  if (ann.type === 'rect' || ann.type === 'blur') {
    const r = normalizeRect(ann.x, ann.y, ann.width, ann.height);
    const minSize = 12;
    let left = r.x;
    let right = r.x + r.width;
    let top = r.y;
    let bottom = r.y + r.height;

    if (handle.includes('w')) left = Math.min(targetX, right - minSize);
    if (handle.includes('e')) right = Math.max(targetX, left + minSize);
    if (handle.includes('n')) top = Math.min(targetY, bottom - minSize);
    if (handle.includes('s')) bottom = Math.max(targetY, top + minSize);

    const x = left;
    const y = top;
    const width = Math.max(minSize, right - left);
    const height = Math.max(minSize, bottom - top);

    if (ann.type === 'rect') {
      const updated: RectAnnotation = { ...ann, x, y, width, height };
      return updated;
    }
    const updated: BlurAnnotation = { ...ann, x, y, width, height };
    return updated;
  }

  return ann;
}
