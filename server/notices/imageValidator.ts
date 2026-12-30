import { AiOrchestrationError } from '../ai/errors';
import {
  MAX_NOTICE_IMAGE_BYTES,
  SUPPORTED_NOTICE_IMAGE_FORMATS,
  SUPPORTED_NOTICE_MIME_TYPES,
  type SupportedNoticeImageFormat,
  type ValidatedNoticeImage,
} from './types';

function sanitizeImageFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .replace(/\.\.+/g, '.')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Invalid notice image filename.',
      { status: 400 },
    );
  }
  return cleaned.slice(0, 180);
}

function extractExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx <= 0 || idx === filename.length - 1) return '';
  return filename.slice(idx + 1).toLowerCase();
}

function extensionToFormat(ext: string): SupportedNoticeImageFormat | null {
  if (ext === 'png') return 'png';
  if (ext === 'jpg' || ext === 'jpeg') return 'jpeg';
  if (ext === 'webp') return 'webp';
  return null;
}

function matchesBytes(
  bytes: Uint8Array,
  signature: readonly number[],
  offset = 0,
): boolean {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
}

function detectImageMagicFormat(
  bytes: Uint8Array,
): SupportedNoticeImageFormat | null {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (matchesBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'png';
  }
  // JPEG: FF D8 FF
  if (matchesBytes(bytes, [0xff, 0xd8, 0xff])) {
    return 'jpeg';
  }
  // WEBP: RIFF....WEBP
  if (
    matchesBytes(bytes, [0x52, 0x49, 0x46, 0x46], 0) &&
    matchesBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'webp';
  }
  return null;
}

function decodeStrictBase64(raw: string): {
  cleanBase64: string;
  bytes: Uint8Array;
} {
  const stripped = raw
    .trim()
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '');

  if (!stripped || stripped.length % 4 !== 0 || !/^[A-Za-z0-9+/]+=*$/.test(stripped)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Image payload must be valid base64-encoded image data.',
      { status: 400 },
    );
  }

  const buf = Buffer.from(stripped, 'base64');
  if (buf.byteLength === 0) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Uploaded notice image is empty.',
      { status: 400 },
    );
  }

  return { cleanBase64: stripped, bytes: new Uint8Array(buf) };
}

function normalizePositiveDimension(val: unknown): number | undefined {
  if (val === undefined || val === null) return undefined;
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0 || val > 20000) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Image dimensions must be valid positive numbers.',
      { status: 400 },
    );
  }
  return Math.round(val);
}

export function validateNoticeImagePayload(
  body: unknown,
  maxBytes: number = MAX_NOTICE_IMAGE_BYTES,
): ValidatedNoticeImage {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Notice scan request must be a JSON object.',
      { status: 400 },
    );
  }

  const input = body as Record<string, unknown>;
  if (typeof input.filename !== 'string' || !input.filename.trim()) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Notice image filename is required.',
      { status: 400 },
    );
  }
  if (typeof input.mimeType !== 'string' || !input.mimeType.trim()) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Notice image MIME type is required.',
      { status: 400 },
    );
  }
  if (typeof input.base64Data !== 'string' || !input.base64Data.trim()) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Notice image data is required.',
      { status: 400 },
    );
  }

  const safeFilename = sanitizeImageFilename(input.filename);
  const ext = extractExtension(safeFilename);
  const expectedFormat = extensionToFormat(ext);
  if (!expectedFormat) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `Unsupported image format "${ext || 'unknown'}". Supported formats: PNG, JPEG, WebP.`,
      { status: 400 },
    );
  }

  const normalizedMime = input.mimeType.split(';')[0].trim().toLowerCase();
  if (!SUPPORTED_NOTICE_MIME_TYPES[expectedFormat].includes(normalizedMime)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `MIME type "${normalizedMime}" does not match supported ${SUPPORTED_NOTICE_IMAGE_FORMATS.join(', ').toUpperCase()} notice images.`,
      { status: 400 },
    );
  }

  if (
    input.sizeBytes !== undefined &&
    (typeof input.sizeBytes !== 'number' ||
      !Number.isFinite(input.sizeBytes) ||
      input.sizeBytes <= 0)
  ) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Invalid image size metadata.',
      { status: 400 },
    );
  }

  if (typeof input.sizeBytes === 'number' && input.sizeBytes > maxBytes) {
    throw new AiOrchestrationError(
      'PAYLOAD_TOO_LARGE',
      `Notice image exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB size limit.`,
      { status: 413 },
    );
  }

  const { cleanBase64, bytes } = decodeStrictBase64(input.base64Data);
  if (bytes.byteLength > maxBytes) {
    throw new AiOrchestrationError(
      'PAYLOAD_TOO_LARGE',
      `Notice image exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB size limit.`,
      { status: 413 },
    );
  }

  const detectedMagic = detectImageMagicFormat(bytes);
  if (!detectedMagic) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Uploaded file content is not a valid PNG, JPEG, or WebP image.',
      { status: 400 },
    );
  }
  if (detectedMagic !== expectedFormat) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `Image file signature (${detectedMagic.toUpperCase()}) does not match the "${ext}" filename.`,
      { status: 400 },
    );
  }

  const canonicalMime: ValidatedNoticeImage['mimeType'] =
    expectedFormat === 'png'
      ? 'image/png'
      : expectedFormat === 'webp'
        ? 'image/webp'
        : 'image/jpeg';

  return {
    safeFilename,
    format: expectedFormat,
    mimeType: canonicalMime,
    sizeBytes: bytes.byteLength,
    base64Data: cleanBase64,
    bytes,
    width: normalizePositiveDimension(input.width),
    height: normalizePositiveDimension(input.height),
  };
}
