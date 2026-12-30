export const MAX_CLIENT_NOTICE_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
export const MIN_NOTICE_LOW_RES_WIDTH = 240;
export const MIN_NOTICE_LOW_RES_HEIGHT = 160;
export const SUPPORTED_NOTICE_IMAGE_ACCEPT =
  '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp';

export type SupportedNoticeFormat = 'png' | 'jpeg' | 'webp';
export type NoticeCanonicalMime = 'image/png' | 'image/jpeg' | 'image/webp';
export type NoticeOcrClarity = 'clear' | 'partial' | 'unclear';
export type NoticeConfidence = 'grounded' | 'uncertain';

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
  mimeType: NoticeCanonicalMime;
  sizeBytes: number;
  ocrTechnology: 'gemini-multimodal-ocr';
  clarity: NoticeOcrClarity;
  extractedText: string;
  ocrWarnings: string[];
  interpretation: NoticeInterpretation | null;
  processedAt: string;
}

export interface NoticeValidationOutcome {
  safeFilename: string;
  format: SupportedNoticeFormat;
  mimeType: NoticeCanonicalMime;
  sizeBytes: number;
}

export interface PreparedNoticeImage {
  safeFilename: string;
  format: SupportedNoticeFormat;
  mimeType: NoticeCanonicalMime;
  sizeBytes: number;
  base64Data: string;
  width?: number;
  height?: number;
  isLowResolution: boolean;
  qualityWarnings: string[];
}

export type NoticeScannerErrorCode =
  | 'INVALID_IMAGE'
  | 'UNSUPPORTED_FORMAT'
  | 'FILE_TOO_LARGE'
  | 'EMPTY_FILE'
  | 'OCR_UNREADABLE'
  | 'NETWORK_ERROR'
  | 'SERVER_ERROR';

export class NoticeScannerError extends Error {
  readonly code: NoticeScannerErrorCode;
  readonly retryable: boolean;

  constructor(
    code: NoticeScannerErrorCode,
    message: string,
    retryable = false,
  ) {
    super(message);
    this.name = 'NoticeScannerError';
    this.code = code;
    this.retryable = retryable;
  }
}
