import { API_ENDPOINTS } from '@/src/api/endpoints';
import { ApiError, httpClient } from '@/src/api/httpClient';
import { preprocessNoticeFile } from './noticeImagePreprocessor';
import {
  NoticeScannerError,
  type NoticeScanResult,
  type PreparedNoticeImage,
} from './types';

export interface NoticeScanRequestPayload {
  filename: string;
  mimeType: string;
  base64Data: string;
  sizeBytes: number;
  width?: number;
  height?: number;
}

export function normalizeNoticeScannerError(err: unknown): NoticeScannerError {
  if (err instanceof NoticeScannerError) {
    return err;
  }

  if (err instanceof ApiError) {
    if (err.status === 413) {
      return new NoticeScannerError('FILE_TOO_LARGE', err.message, false);
    }
    if (err.status === 422) {
      return new NoticeScannerError('OCR_UNREADABLE', err.message, true);
    }
    if (err.status === 400) {
      return new NoticeScannerError('INVALID_IMAGE', err.message, false);
    }
    return new NoticeScannerError(
      'SERVER_ERROR',
      err.message,
      err.status >= 500 || err.status === 429,
    );
  }

  if (err instanceof Error) {
    const isAbort = err.name === 'AbortError';
    return new NoticeScannerError(
      'NETWORK_ERROR',
      isAbort
        ? 'The notice scan request timed out or was cancelled. Try again.'
        : err.message,
      true,
    );
  }

  return new NoticeScannerError(
    'SERVER_ERROR',
    'Unable to scan the notice image right now. Please try again.',
    true,
  );
}

export async function scanPreparedNotice(
  prepared: PreparedNoticeImage,
  options?: { signal?: AbortSignal },
): Promise<NoticeScanResult> {
  const payload: NoticeScanRequestPayload = {
    filename: prepared.safeFilename,
    mimeType: prepared.mimeType,
    base64Data: prepared.base64Data,
    sizeBytes: prepared.sizeBytes,
    width: prepared.width,
    height: prepared.height,
  };

  try {
    return await httpClient.post<NoticeScanResult>(
      API_ENDPOINTS.noticesScan,
      payload,
      {
        timeoutMs: 30000,
        signal: options?.signal,
      },
    );
  } catch (err: unknown) {
    throw normalizeNoticeScannerError(err);
  }
}

export async function scanNoticeFile(
  file: File,
  options?: { signal?: AbortSignal; previewUrl?: string },
): Promise<{ prepared: PreparedNoticeImage; result: NoticeScanResult }> {
  const prepared = await preprocessNoticeFile(file, options?.previewUrl);
  const result = await scanPreparedNotice(prepared, { signal: options?.signal });
  return { prepared, result };
}
