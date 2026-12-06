import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  ALL_METADATA_KEYS,
  type Annotation,
  type CaptureMode,
  type PinMarkSession,
  type PortableSessionJson,
  type SessionSummaryItem,
  type Severity,
  type TechnicalMetadata,
} from '../types/pinmark';
import { createDefaultIncludedMetadata } from './metadataParser';

interface PinMarkDbSchema extends DBSchema {
  sessions: {
    key: string;
    value: PinMarkSession;
    indexes: { 'by-updated': number };
  };
}

const DB_NAME = 'pinmark-db';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';

let dbPromise: Promise<IDBPDatabase<PinMarkDbSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<PinMarkDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<PinMarkDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('by-updated', 'updatedAt');
        }
      },
    });
  }
  return dbPromise;
}

export async function saveSession(session: PinMarkSession): Promise<void> {
  const db = await getDb();
  await db.put(STORE_NAME, session);
}

export async function getSession(id: string): Promise<PinMarkSession | undefined> {
  const db = await getDb();
  return db.get(STORE_NAME, id);
}

export async function deleteSession(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_NAME, id);
}

export async function clearAllSessions(): Promise<void> {
  const db = await getDb();
  await db.clear(STORE_NAME);
}

export async function listSessions(): Promise<{
  items: SessionSummaryItem[];
  totalBytes: number;
}> {
  const db = await getDb();
  const all = await db.getAll(STORE_NAME);
  all.sort((a, b) => b.updatedAt - a.updatedAt);

  let totalBytes = 0;
  const items: SessionSummaryItem[] = all.map((s) => {
    const blobSize = s.imageBlob?.size ?? 0;
    const thumbSize = s.thumbnailDataUrl?.length ?? 0;
    const sizeBytes = blobSize + thumbSize + 2048;
    totalBytes += sizeBytes;
    const pinCount = s.annotations.filter((a) => a.type === 'pin').length;
    return {
      id: s.id,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      title: s.title,
      url: s.metadata.url,
      captureMode: s.captureMode,
      pinCount,
      annotationCount: s.annotations.length,
      thumbnailDataUrl: s.thumbnailDataUrl,
      sizeBytes,
    };
  });

  return { items, totalBytes };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to encode screenshot blob to data URL.'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!match) {
    throw new Error('Invalid base64 image data URL in session file.');
  }
  const mime = match[1];
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function serializeSessionToJson(session: PinMarkSession): Promise<string> {
  const imageDataUrl = await blobToDataUrl(session.imageBlob);
  const payload: PortableSessionJson = {
    schemaVersion: 1,
    app: 'PinMark',
    exportedAt: new Date().toISOString(),
    session: {
      id: session.id,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      title: session.title,
      summary: session.summary,
      captureMode: session.captureMode,
      truncated: session.truncated,
      truncationNote: session.truncationNote,
      imageWidth: session.imageWidth,
      imageHeight: session.imageHeight,
      imageDataUrl,
      metadata: session.metadata,
      includedMetadataKeys: session.includedMetadataKeys,
      annotations: session.annotations,
    },
  };
  return JSON.stringify(payload, null, 2);
}

function normalizeImportedMetadata(raw: unknown): TechnicalMetadata {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof TechnicalMetadata, unknown>>;
  const out = {} as TechnicalMetadata;
  for (const key of ALL_METADATA_KEYS) {
    out[key] = typeof src[key] === 'string' ? src[key] : '';
  }
  return out;
}

const VALID_CAPTURE_MODES: CaptureMode[] = ['full', 'visible', 'region', 'upload'];
const VALID_SEVERITIES: Severity[] = ['critical', 'major', 'minor', 'suggestion'];
const DEFAULT_ANNOTATION_COLOR = '#ef4444';

function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function nonEmptyString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function optionalString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Validate and coerce a single annotation from an untrusted portable JSON file so that a
 * malformed/hand-edited file cannot crash rendering, hit-testing, or exports downstream.
 */
function normalizeImportedAnnotation(raw: unknown, index: number): Annotation | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;

  const id = nonEmptyString(a.id, `imp-ann-${index}`);
  const color = nonEmptyString(a.color, DEFAULT_ANNOTATION_COLOR);
  const strokeWidth = clamp(finiteNumber(a.strokeWidth, 4), 0.5, 64);

  switch (a.type) {
    case 'pin': {
      const severity = VALID_SEVERITIES.includes(a.severity as Severity)
        ? (a.severity as Severity)
        : 'major';
      return {
        id,
        type: 'pin',
        color,
        strokeWidth,
        number: Math.max(1, Math.round(finiteNumber(a.number, index + 1))),
        x: finiteNumber(a.x),
        y: finiteNumber(a.y),
        title: optionalString(a.title),
        description: optionalString(a.description),
        severity,
      };
    }
    case 'arrow':
      return {
        id,
        type: 'arrow',
        color,
        strokeWidth,
        x1: finiteNumber(a.x1),
        y1: finiteNumber(a.y1),
        x2: finiteNumber(a.x2),
        y2: finiteNumber(a.y2),
      };
    case 'rect':
      return {
        id,
        type: 'rect',
        color,
        strokeWidth,
        x: finiteNumber(a.x),
        y: finiteNumber(a.y),
        width: Math.max(0, finiteNumber(a.width)),
        height: Math.max(0, finiteNumber(a.height)),
      };
    case 'blur':
      return {
        id,
        type: 'blur',
        color,
        strokeWidth,
        x: finiteNumber(a.x),
        y: finiteNumber(a.y),
        width: Math.max(0, finiteNumber(a.width)),
        height: Math.max(0, finiteNumber(a.height)),
        pixelSize: clamp(finiteNumber(a.pixelSize, 12), 1, 200),
      };
    case 'text':
      return {
        id,
        type: 'text',
        color,
        strokeWidth,
        x: finiteNumber(a.x),
        y: finiteNumber(a.y),
        text: optionalString(a.text),
        fontSize: clamp(finiteNumber(a.fontSize, 20), 6, 240),
      };
    case 'freehand': {
      const points = Array.isArray(a.points)
        ? a.points.flatMap((point) => {
            if (!point || typeof point !== 'object') return [];
            const p = point as Record<string, unknown>;
            if (typeof p.x !== 'number' || !Number.isFinite(p.x)) return [];
            if (typeof p.y !== 'number' || !Number.isFinite(p.y)) return [];
            return [{ x: p.x, y: p.y }];
          })
        : [];
      if (points.length < 2) return null;
      return { id, type: 'freehand', color, strokeWidth, points };
    }
    default:
      return null;
  }
}

function normalizeImportedAnnotations(raw: unknown): Annotation[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const out: Annotation[] = [];
  raw.forEach((item, index) => {
    const annotation = normalizeImportedAnnotation(item, index);
    if (!annotation) return;
    // Guarantee unique ids so selection/history actions target the right annotation.
    if (seenIds.has(annotation.id)) {
      annotation.id = `${annotation.id}-${index}`;
    }
    seenIds.add(annotation.id);
    out.push(annotation);
  });
  return out;
}

export function parseImportedSessionJson(rawJson: string): PinMarkSession {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('File is not valid JSON.');
  }

  const obj = parsed as Partial<PortableSessionJson>;
  if (obj?.app !== 'PinMark' || obj?.schemaVersion !== 1 || !obj.session) {
    throw new Error('Unrecognized PinMark session file format.');
  }

  const s = obj.session;
  const imageDataUrl = typeof s.imageDataUrl === 'string' ? s.imageDataUrl : '';
  if (!imageDataUrl.startsWith('data:image/')) {
    throw new Error('Session file is missing embedded screenshot image data.');
  }

  const imageBlob = dataUrlToBlob(imageDataUrl);
  const defaultIncluded = createDefaultIncludedMetadata();
  for (const key of ALL_METADATA_KEYS) {
    if (s.includedMetadataKeys && typeof s.includedMetadataKeys[key] === 'boolean') {
      defaultIncluded[key] = s.includedMetadataKeys[key];
    }
  }

  const now = Date.now();
  return {
    id: `imp-${now}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Number.isFinite(s.createdAt) ? (s.createdAt as number) : now,
    updatedAt: now,
    title: typeof s.title === 'string' && s.title.trim() ? s.title : 'Imported PinMark Report',
    summary: typeof s.summary === 'string' ? s.summary : '',
    captureMode: VALID_CAPTURE_MODES.includes(s.captureMode as CaptureMode)
      ? (s.captureMode as CaptureMode)
      : 'upload',
    truncated: Boolean(s.truncated),
    truncationNote: typeof s.truncationNote === 'string' ? s.truncationNote : undefined,
    imageWidth: Math.max(0, Math.round(finiteNumber(s.imageWidth))),
    imageHeight: Math.max(0, Math.round(finiteNumber(s.imageHeight))),
    imageBlob,
    thumbnailDataUrl: imageDataUrl.length < 180_000 ? imageDataUrl : '',
    metadata: normalizeImportedMetadata(s.metadata),
    includedMetadataKeys: defaultIncluded,
    annotations: normalizeImportedAnnotations(s.annotations),
  };
}
