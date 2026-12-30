export const SUPPORTED_NOTICE_IMAGE_FORMATS = ['png', 'jpeg', 'webp'] as const;
export type SupportedNoticeImageFormat =
  (typeof SUPPORTED_NOTICE_IMAGE_FORMATS)[number];

export const SUPPORTED_NOTICE_MIME_TYPES: Record<
  SupportedNoticeImageFormat,
  readonly string[]
> = {
  png: ['image/png'],
  jpeg: ['image/jpeg', 'image/jpg'],
  webp: ['image/webp'],
};

export const MAX_NOTICE_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB decoded limit
export const MIN_NOTICE_LOW_RES_WIDTH = 240;
export const MIN_NOTICE_LOW_RES_HEIGHT = 160;
export const MIN_READABLE_OCR_CHARS = 8;

export type NoticeOcrClarity = 'clear' | 'partial' | 'unclear';
export type NoticeConfidence = 'grounded' | 'uncertain';

export interface NoticeImageUploadInput {
  filename: string;
  mimeType: string;
  base64Data: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
}

export interface ValidatedNoticeImage {
  safeFilename: string;
  format: SupportedNoticeImageFormat;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  sizeBytes: number;
  base64Data: string;
  bytes: Uint8Array;
  width?: number;
  height?: number;
}

export interface PreprocessedNoticeImage {
  validated: ValidatedNoticeImage;
  width?: number;
  height?: number;
  isLowResolution: boolean;
  qualityWarnings: string[];
}

export interface RawNoticeOcrOutput {
  rawText: string;
  readability?: NoticeOcrClarity;
  qualityNote?: string;
}

/**
 * Dependency-injection boundary for notice image OCR.
 * Production uses Gemini multimodal vision via `@google/genai` `ai.interactions.create()`.
 */
export interface NoticeOcrAdapter {
  extractTextFromImage(params: {
    model: string;
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
    base64Data: string;
    qualityHint?: string;
    signal?: AbortSignal;
  }): Promise<RawNoticeOcrOutput>;
}

export interface StructuredNoticeFields {
  title: string | null;
  date: string | null;
  eventInfo: string | null;
  venue: string | null;
  deadlines: string[];
  instructions: string[];
}

export interface NoticeInterpretation {
  summary: string;
  fields: StructuredNoticeFields;
  confidence: NoticeConfidence;
  warnings: string[];
}

export interface NoticeScanResult {
  filename: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  sizeBytes: number;
  ocrTechnology: 'gemini-multimodal-ocr';
  clarity: NoticeOcrClarity;
  extractedText: string;
  ocrWarnings: string[];
  interpretation: NoticeInterpretation | null;
  processedAt: string;
}
