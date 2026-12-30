import {
  MAX_CLIENT_NOTICE_IMAGE_BYTES,
  NoticeScannerError,
  type NoticeCanonicalMime,
  type NoticeValidationOutcome,
  type SupportedNoticeFormat,
} from './types';

const ALLOWED_EXTENSIONS: Record<string, SupportedNoticeFormat> = {
  png: 'png',
  jpg: 'jpeg',
  jpeg: 'jpeg',
  webp: 'webp',
};

const ALLOWED_MIME_BY_FORMAT: Record<SupportedNoticeFormat, readonly string[]> = {
  png: ['image/png'],
  jpeg: ['image/jpeg', 'image/jpg'],
  webp: ['image/webp'],
};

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

export function sanitizeNoticeFilename(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .replace(/\.\.+/g, '.')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new NoticeScannerError(
      'INVALID_IMAGE',
      'Invalid notice image filename.',
      false,
    );
  }
  return cleaned.slice(0, 180);
}

export function detectMagicImageFormat(
  bytes: Uint8Array,
): SupportedNoticeFormat | null {
  if (matchesBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'png';
  }
  if (matchesBytes(bytes, [0xff, 0xd8, 0xff])) {
    return 'jpeg';
  }
  if (
    matchesBytes(bytes, [0x52, 0x49, 0x46, 0x46], 0) &&
    matchesBytes(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'webp';
  }
  return null;
}

export function validateNoticeImageBytes(input: {
  name: string;
  type: string;
  size: number;
  headerBytes: Uint8Array;
  maxBytes?: number;
}): NoticeValidationOutcome {
  const maxBytes = input.maxBytes ?? MAX_CLIENT_NOTICE_IMAGE_BYTES;
  const safeFilename = sanitizeNoticeFilename(input.name);
  const dotIdx = safeFilename.lastIndexOf('.');
  const ext =
    dotIdx > 0 && dotIdx < safeFilename.length - 1
      ? safeFilename.slice(dotIdx + 1).toLowerCase()
      : '';

  const expectedFormat = ALLOWED_EXTENSIONS[ext];
  if (!expectedFormat) {
    throw new NoticeScannerError(
      'UNSUPPORTED_FORMAT',
      `Unsupported image format "${ext || 'unknown'}". Upload a PNG, JPEG, or WebP notice photo.`,
      false,
    );
  }

  const normalizedMime = input.type.split(';')[0].trim().toLowerCase();
  if (
    normalizedMime &&
    !ALLOWED_MIME_BY_FORMAT[expectedFormat].includes(normalizedMime)
  ) {
    throw new NoticeScannerError(
      'UNSUPPORTED_FORMAT',
      `File type "${normalizedMime}" does not match a ${expectedFormat.toUpperCase()} notice image.`,
      false,
    );
  }

  if (!Number.isFinite(input.size) || input.size <= 0) {
    throw new NoticeScannerError(
      'EMPTY_FILE',
      'The selected image file is empty. Choose a valid notice image.',
      false,
    );
  }

  if (input.size > maxBytes) {
    throw new NoticeScannerError(
      'FILE_TOO_LARGE',
      `Notice image exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit. Choose a smaller or compressed photo.`,
      false,
    );
  }

  const detectedMagic = detectMagicImageFormat(input.headerBytes);
  if (!detectedMagic) {
    throw new NoticeScannerError(
      'INVALID_IMAGE',
      'This file does not appear to be a valid PNG, JPEG, or WebP image.',
      false,
    );
  }

  if (detectedMagic !== expectedFormat) {
    throw new NoticeScannerError(
      'INVALID_IMAGE',
      `File content (${detectedMagic.toUpperCase()}) does not match the ".${ext}" file extension.`,
      false,
    );
  }

  const canonicalMime: NoticeCanonicalMime =
    expectedFormat === 'png'
      ? 'image/png'
      : expectedFormat === 'webp'
        ? 'image/webp'
        : 'image/jpeg';

  return {
    safeFilename,
    format: expectedFormat,
    mimeType: canonicalMime,
    sizeBytes: input.size,
  };
}

export async function validateNoticeFile(
  file: File,
  maxBytes: number = MAX_CLIENT_NOTICE_IMAGE_BYTES,
): Promise<NoticeValidationOutcome> {
  if (!file) {
    throw new NoticeScannerError(
      'INVALID_IMAGE',
      'Choose a notice image to scan.',
      false,
    );
  }

  const headerSlice = await file.slice(0, 16).arrayBuffer();
  const headerBytes = new Uint8Array(headerSlice);

  return validateNoticeImageBytes({
    name: file.name,
    type: file.type,
    size: file.size,
    headerBytes,
    maxBytes,
  });
}
