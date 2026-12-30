import { AiOrchestrationError } from '../ai/errors';
import type { GeminiClientAdapter } from '../ai/types';
import type { ServerEnvConfig } from '../config/env';
import { preprocessNoticeImage } from './imagePreprocessor';
import { validateNoticeImagePayload } from './imageValidator';
import { interpretExtractedNotice } from './noticeInterpreter';
import { getNoticeOcrAdapter } from './ocrProcessor';
import { extractNormalizedNoticeText } from './textNormalizer';
import { validateExtractedOcrText } from './extractionValidator';
import type { NoticeOcrAdapter, NoticeScanResult } from './types';

export interface ScanNoticeDependencies {
  config: ServerEnvConfig;
  ocrAdapter?: NoticeOcrAdapter;
  geminiAdapter?: GeminiClientAdapter;
}

async function withTimeout<T>(
  work: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await work(controller.signal);
  } finally {
    globalThis.clearTimeout(timer);
  }
}

/**
 * Full Stage 17 modular notice scanning & OCR pipeline:
 * 1. Validate image (extension, MIME, size, magic bytes).
 * 2. Preprocess & check image resolution/quality.
 * 3. Run OCR via Gemini multimodal adapter (transcribe only visible text).
 * 4. Normalize & validate extracted OCR text (reject blank/unreadable images cleanly).
 * 5. Interpret structured notice details via Stage 8 Gemini orchestration and validate grounding.
 */
export async function scanCollegeNotice(
  rawBody: unknown,
  deps: ScanNoticeDependencies,
): Promise<NoticeScanResult> {
  const validated = validateNoticeImagePayload(rawBody);
  const preprocessed = preprocessNoticeImage(validated);
  if (!deps.ocrAdapter && !deps.config.hasGeminiKey) {
    throw new AiOrchestrationError(
      'GEMINI_NOT_CONFIGURED',
      'Gemini API key is not configured on the server. Please configure GEMINI_API_KEY in Settings > Secrets.',
      { status: 503, retryable: false },
    );
  }
  const ocrAdapter = deps.ocrAdapter ?? getNoticeOcrAdapter();

  const rawOcr = await withTimeout(
    (signal) =>
      ocrAdapter.extractTextFromImage({
        model: deps.config.geminiModel,
        mimeType: preprocessed.validated.mimeType,
        base64Data: preprocessed.validated.base64Data,
        qualityHint: preprocessed.qualityWarnings.join(' '),
        signal,
      }),
    deps.config.geminiTimeoutMs,
  );

  const normalizedText = extractNormalizedNoticeText(rawOcr.rawText);
  const ocrReport = validateExtractedOcrText({
    normalizedText,
    modelReadability: rawOcr.readability,
    qualityWarnings: preprocessed.qualityWarnings,
    qualityNote: rawOcr.qualityNote,
  });

  const interpretation = await interpretExtractedNotice({
    extractedText: normalizedText,
    clarity: ocrReport.clarity,
    config: deps.config,
    geminiAdapter: deps.geminiAdapter,
  });

  return {
    filename: preprocessed.validated.safeFilename,
    mimeType: preprocessed.validated.mimeType,
    sizeBytes: preprocessed.validated.sizeBytes,
    ocrTechnology: 'gemini-multimodal-ocr',
    clarity: ocrReport.clarity,
    extractedText: normalizedText,
    ocrWarnings: ocrReport.warnings,
    interpretation,
    processedAt: new Date().toISOString(),
  };
}
