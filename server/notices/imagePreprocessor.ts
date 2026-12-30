import {
  MIN_NOTICE_LOW_RES_HEIGHT,
  MIN_NOTICE_LOW_RES_WIDTH,
  type PreprocessedNoticeImage,
  type ValidatedNoticeImage,
} from './types';

function readPngDimensions(
  bytes: Uint8Array,
): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  // IHDR width at 16..19, height at 20..23 (big-endian)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width > 0 && height > 0) return { width, height };
  return null;
}

function readJpegDimensions(
  bytes: Uint8Array,
): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    offset += 2;
    // SOF0 (0xC0) or SOF2 (0xC2)
    if (marker === 0xc0 || marker === 0xc2) {
      if (offset + 7 > bytes.length) break;
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      if (width > 0 && height > 0) return { width, height };
      return null;
    }
    if (offset + 2 > bytes.length) break;
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2) break;
    offset += segmentLength;
  }
  return null;
}

export function preprocessNoticeImage(
  validated: ValidatedNoticeImage,
): PreprocessedNoticeImage {
  let width = validated.width;
  let height = validated.height;

  if (!width || !height) {
    const parsed =
      validated.format === 'png'
        ? readPngDimensions(validated.bytes)
        : validated.format === 'jpeg'
          ? readJpegDimensions(validated.bytes)
          : null;
    if (parsed) {
      width = width ?? parsed.width;
      height = height ?? parsed.height;
    }
  }

  const qualityWarnings: string[] = [];
  let isLowResolution = false;

  if (
    (width !== undefined && width < MIN_NOTICE_LOW_RES_WIDTH) ||
    (height !== undefined && height < MIN_NOTICE_LOW_RES_HEIGHT)
  ) {
    isLowResolution = true;
    qualityWarnings.push(
      'Image resolution is low, so some notice text may be blurry or unreadable.',
    );
  }

  if (validated.sizeBytes < 2048) {
    isLowResolution = true;
    qualityWarnings.push(
      'Image file size is very small; small or compressed text may not scan completely.',
    );
  }

  return {
    validated,
    width,
    height,
    isLowResolution,
    qualityWarnings,
  };
}
