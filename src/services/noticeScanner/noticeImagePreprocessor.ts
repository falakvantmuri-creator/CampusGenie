import { validateNoticeFile } from './noticeImageValidator';
import {
  MIN_NOTICE_LOW_RES_HEIGHT,
  MIN_NOTICE_LOW_RES_WIDTH,
  type PreparedNoticeImage,
} from './types';

export function evaluateImageDimensions(
  width?: number,
  height?: number,
): { isLowResolution: boolean; warnings: string[] } {
  if (typeof width !== 'number' || typeof height !== 'number') {
    return { isLowResolution: false, warnings: [] };
  }

  const isLowResolution =
    width < MIN_NOTICE_LOW_RES_WIDTH || height < MIN_NOTICE_LOW_RES_HEIGHT;

  if (!isLowResolution) {
    return { isLowResolution: false, warnings: [] };
  }

  return {
    isLowResolution: true,
    warnings: [
      `Low image resolution (${width}x${height} px). Text may appear blurry or partial — upload a clearer photo if details are missing.`,
    ],
  };
}

export function createSafePreviewUrl(file: File): string {
  return URL.createObjectURL(file);
}

export function revokeSafePreviewUrl(url: string | null | undefined): void {
  if (url && url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function inspectBrowserImageDimensions(
  previewUrl: string,
): Promise<{ width?: number; height?: number }> {
  if (typeof Image === 'undefined') {
    return {};
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth > 0 ? img.naturalWidth : undefined,
        height: img.naturalHeight > 0 ? img.naturalHeight : undefined,
      });
    };
    img.onerror = () => {
      resolve({});
    };
    img.src = previewUrl;
  });
}

export async function preprocessNoticeFile(
  file: File,
  existingPreviewUrl?: string,
): Promise<PreparedNoticeImage> {
  const validated = await validateNoticeFile(file);
  const ownsPreview = !existingPreviewUrl;
  const previewUrl = existingPreviewUrl ?? createSafePreviewUrl(file);

  try {
    const [dimensions, buffer] = await Promise.all([
      inspectBrowserImageDimensions(previewUrl),
      file.arrayBuffer(),
    ]);
    const quality = evaluateImageDimensions(dimensions.width, dimensions.height);

    return {
      safeFilename: validated.safeFilename,
      format: validated.format,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      base64Data: arrayBufferToBase64(buffer),
      width: dimensions.width,
      height: dimensions.height,
      isLowResolution: quality.isLowResolution,
      qualityWarnings: quality.warnings,
    };
  } finally {
    if (ownsPreview) {
      revokeSafePreviewUrl(previewUrl);
    }
  }
}
