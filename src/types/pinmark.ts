export type CaptureMode = 'full' | 'visible' | 'region' | 'upload';

export type Severity = 'critical' | 'major' | 'minor' | 'suggestion';

export type ToolType =
  | 'select'
  | 'pin'
  | 'arrow'
  | 'rect'
  | 'freehand'
  | 'blur'
  | 'text';

export type StrokeSize = 'S' | 'M' | 'L';

export type ThemeMode = 'dark' | 'light';

export const ANNOTATION_COLORS = [
  { name: 'Red', value: '#ef4444' },
  { name: 'Orange', value: '#f97316' },
  { name: 'Blue', value: '#3b82f6' },
  { name: 'Green', value: '#22c55e' },
  { name: 'Purple', value: '#a855f7' },
] as const;

export const STROKE_WIDTH_MAP: Record<StrokeSize, number> = {
  S: 2,
  M: 4,
  L: 6,
};

export interface Point {
  x: number;
  y: number;
}

export interface BaseAnnotation {
  id: string;
  color: string;
  strokeWidth: number;
}

export interface PinAnnotation extends BaseAnnotation {
  type: 'pin';
  number: number;
  x: number;
  y: number;
  title: string;
  description: string;
  severity: Severity;
}

export interface ArrowAnnotation extends BaseAnnotation {
  type: 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RectAnnotation extends BaseAnnotation {
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FreehandAnnotation extends BaseAnnotation {
  type: 'freehand';
  points: Point[];
}

export interface BlurAnnotation extends BaseAnnotation {
  type: 'blur';
  x: number;
  y: number;
  width: number;
  height: number;
  pixelSize: number;
}

export interface TextAnnotation extends BaseAnnotation {
  type: 'text';
  x: number;
  y: number;
  text: string;
  fontSize: number;
}

export type Annotation =
  | PinAnnotation
  | ArrowAnnotation
  | RectAnnotation
  | FreehandAnnotation
  | BlurAnnotation
  | TextAnnotation;

export interface TechnicalMetadata {
  pageTitle: string;
  url: string;
  viewport: string;
  screenResolution: string;
  devicePixelRatio: string;
  browserZoomEstimate: string;
  browser: string;
  os: string;
  timestampIso: string;
  timestampLocal: string;
  timezone: string;
  brokenImagesCount: string;
  viewportMeta: string;
}

export type MetadataFieldKey = keyof TechnicalMetadata;

export const METADATA_FIELD_LABELS: Record<MetadataFieldKey, string> = {
  pageTitle: 'Page Title',
  url: 'URL',
  viewport: 'Viewport Size',
  screenResolution: 'Screen Resolution',
  devicePixelRatio: 'Device Pixel Ratio',
  browserZoomEstimate: 'Browser Zoom (Est.)',
  browser: 'Browser',
  os: 'Operating System',
  timestampIso: 'Timestamp (ISO 8601)',
  timestampLocal: 'Local Date & Time',
  timezone: 'Timezone',
  brokenImagesCount: 'Broken Images',
  viewportMeta: 'Viewport Meta Tag',
};

export const ALL_METADATA_KEYS: MetadataFieldKey[] = [
  'pageTitle',
  'url',
  'viewport',
  'screenResolution',
  'devicePixelRatio',
  'browserZoomEstimate',
  'browser',
  'os',
  'timestampLocal',
  'timestampIso',
  'timezone',
  'brokenImagesCount',
  'viewportMeta',
];

export interface PinMarkSession {
  id: string;
  createdAt: number;
  updatedAt: number;
  title: string;
  summary: string;
  captureMode: CaptureMode;
  truncated: boolean;
  truncationNote?: string;
  imageWidth: number;
  imageHeight: number;
  imageBlob: Blob;
  thumbnailDataUrl: string;
  metadata: TechnicalMetadata;
  includedMetadataKeys: Record<MetadataFieldKey, boolean>;
  annotations: Annotation[];
}

export interface SessionSummaryItem {
  id: string;
  createdAt: number;
  updatedAt: number;
  title: string;
  url: string;
  captureMode: CaptureMode;
  pinCount: number;
  annotationCount: number;
  thumbnailDataUrl: string;
  sizeBytes: number;
}

export interface PortableSessionJson {
  schemaVersion: 1;
  app: 'PinMark';
  exportedAt: string;
  session: {
    id: string;
    createdAt: number;
    updatedAt: number;
    title: string;
    summary: string;
    captureMode: CaptureMode;
    truncated: boolean;
    truncationNote?: string;
    imageWidth: number;
    imageHeight: number;
    imageDataUrl: string;
    metadata: TechnicalMetadata;
    includedMetadataKeys: Record<MetadataFieldKey, boolean>;
    annotations: Annotation[];
  };
}

export interface UserPreferences {
  theme: ThemeMode;
  defaultDelaySec: 0 | 3 | 5;
  pdfIncludeThumbnails: boolean;
}

export interface PageGeometry {
  scrollWidth: number;
  scrollHeight: number;
  innerWidth: number;
  innerHeight: number;
  devicePixelRatio: number;
  originalScrollX: number;
  originalScrollY: number;
}

export interface RegionSelection {
  x: number;
  y: number;
  width: number;
  height: number;
  devicePixelRatio: number;
}

export interface StartCaptureMessage {
  type: 'START_CAPTURE';
  mode: Exclude<CaptureMode, 'upload'>;
  delaySec: 0 | 3 | 5;
  tabId: number;
  windowId: number;
}

export interface CaptureStatusResponse {
  ok: boolean;
  error?: string;
}
