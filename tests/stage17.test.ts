import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApiApp } from '../server/app';
import type { GeminiClientAdapter } from '../server/ai/types';
import type { ServerEnvConfig } from '../server/config/env';
import type { NoticeOcrAdapter } from '../server/notices/types';
import { APP_ROUTES, findRouteDefinition } from '../src/config/routes';
import {
  evaluateImageDimensions,
  NoticeScannerError,
  validateNoticeImageBytes,
} from '../src/services/noticeScanner';

const TEST_CONFIG: ServerEnvConfig = {
  port: 0,
  nodeEnv: 'test',
  hasGeminiKey: true,
  geminiModel: 'gemini-helium',
  geminiTimeoutMs: 5000,
  aiMaxInputLength: 4000,
  aiMaxContextMessages: 6,
  aiMaxContextChars: 6000,
  aiMaxOutputChars: 16000,
  aiMaxRetries: 0,
  aiRateLimitMax: 100,
  aiRateLimitWindowMs: 60_000,
  ragTopK: 4,
  ragMinScore: 0.2,
  ragMaxContextChars: 4000,
  mongoUriConfigured: false,
  pineconeKeyConfigured: false,
};

function makePngBytes(extraSize = 32): Uint8Array {
  const bytes = new Uint8Array(8 + extraSize);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  return bytes;
}

function makeJpegBytes(extraSize = 32): Uint8Array {
  const bytes = new Uint8Array(4 + extraSize);
  bytes.set([0xff, 0xd8, 0xff, 0xe0], 0);
  return bytes;
}

function makeWebpBytes(extraSize = 32): Uint8Array {
  const bytes = new Uint8Array(12 + extraSize);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  return bytes;
}

function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

async function postJson(
  baseUrl: string,
  routePath: string,
  body: unknown,
): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch(`${baseUrl}${routePath}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as Record<string, unknown>;
  return { status: res.status, data };
}

describe('Stage 17 — Notice Scanner and OCR Infrastructure', () => {
  let server: http.Server;
  let baseUrl = '';
  let nextOcrResult: {
    rawText: string;
    readability?: 'clear' | 'partial' | 'unclear';
    qualityNote?: string;
  } = {
    rawText:
      'END SEMESTER EXAMINATION NOTICE\nDate: 18 May 2026\nVenue: Main Examination Block B\nCarry your college ID card 15 minutes before reporting.\nSubmission deadline: 10 May 2026.',
    readability: 'clear',
  };
  let nextInterpretationJson = JSON.stringify({
    title: 'END SEMESTER EXAMINATION NOTICE',
    date: '18 May 2026',
    eventInfo: 'End Semester Examination reporting notice',
    venue: 'Main Examination Block B',
    deadlines: ['10 May 2026'],
    instructions: ['Carry your college ID card 15 minutes before reporting.'],
    summary:
      'End semester examinations will take place at Main Examination Block B on 18 May 2026; bring your college ID card 15 minutes early.',
  });

  const mockOcrAdapter: NoticeOcrAdapter = {
    async extractTextFromImage() {
      return nextOcrResult;
    },
  };

  const mockGeminiAdapter: GeminiClientAdapter = {
    async generateText() {
      return {
        text: nextInterpretationJson,
        model: 'gemini-helium',
      };
    },
  };

  before(async () => {
    const app = createApiApp({
      config: TEST_CONFIG,
      noticeOcrAdapter: mockOcrAdapter,
      adapter: mockGeminiAdapter,
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('scans valid PNG, JPEG, and WebP notice images and separates verbatim OCR text from AI interpretation', async () => {
    nextOcrResult = {
      rawText:
        'END SEMESTER EXAMINATION NOTICE\nDate: 18 May 2026\nVenue: Main Examination Block B\nCarry your college ID card 15 minutes before reporting.\nSubmission deadline: 10 May 2026.',
      readability: 'clear',
    };
    nextInterpretationJson = JSON.stringify({
      title: 'END SEMESTER EXAMINATION NOTICE',
      date: '18 May 2026',
      eventInfo: 'End Semester Examination',
      venue: 'Main Examination Block B',
      deadlines: ['10 May 2026'],
      instructions: ['Carry your college ID card 15 minutes before reporting.'],
      summary:
        'End semester examination notice for 18 May 2026 at Main Examination Block B.',
    });

    const cases = [
      { filename: 'exam-notice.png', mimeType: 'image/png', bytes: makePngBytes(4096) },
      { filename: 'circular.jpg', mimeType: 'image/jpeg', bytes: makeJpegBytes(4096) },
      { filename: 'poster.webp', mimeType: 'image/webp', bytes: makeWebpBytes(4096) },
    ];

    for (const item of cases) {
      const { status, data } = await postJson(baseUrl, '/api/notices/scan', {
        filename: item.filename,
        mimeType: item.mimeType,
        base64Data: toBase64(item.bytes),
        sizeBytes: item.bytes.byteLength,
        width: 1080,
        height: 1440,
      });

      assert.equal(status, 200);
      assert.equal(data.ocrTechnology, 'gemini-multimodal-ocr');
      assert.equal(data.clarity, 'clear');
      assert.match(String(data.extractedText), /END SEMESTER EXAMINATION NOTICE/);

      const interp = data.interpretation as {
        confidence: string;
        summary: string;
        fields: {
          title: string | null;
          date: string | null;
          venue: string | null;
          deadlines: string[];
          instructions: string[];
        };
      };
      assert.equal(interp.confidence, 'grounded');
      assert.equal(interp.fields.title, 'END SEMESTER EXAMINATION NOTICE');
      assert.equal(interp.fields.date, '18 May 2026');
      assert.equal(interp.fields.venue, 'Main Examination Block B');
      assert.deepEqual(interp.fields.deadlines, ['10 May 2026']);
      assert.equal(interp.fields.instructions.length, 1);
    }
  });

  it('drops ungrounded AI hallucinations and marks confidence uncertain when OCR is partial or low-resolution', async () => {
    nextOcrResult = {
      rawText: 'LIBRARY TIMINGS NOTICE\nExtended hours on [UNREADABLE] 2026.',
      readability: 'partial',
      qualityNote: 'Bottom corner has shadow glare.',
    };
    nextInterpretationJson = JSON.stringify({
      title: 'LIBRARY TIMINGS NOTICE',
      date: '25 December 2030', // Fabricated — not in OCR text!
      venue: 'Secret Underground Bunker', // Fabricated — not in OCR text!
      eventInfo: 'Extended library hours',
      deadlines: ['Register by midnight on Mars'], // Fabricated!
      instructions: ['Bring valid student ID'], // Fabricated!
      summary: 'Library extended hours notice.',
    });

    const bytes = makePngBytes(64);
    const { status, data } = await postJson(baseUrl, '/api/notices/scan', {
      filename: 'blurry.png',
      mimeType: 'image/png',
      base64Data: toBase64(bytes),
      sizeBytes: bytes.byteLength,
      width: 180,
      height: 120,
    });

    assert.equal(status, 200);
    assert.equal(data.clarity, 'partial');
    assert.ok(Array.isArray(data.ocrWarnings) && data.ocrWarnings.length >= 2);

    const interp = data.interpretation as {
      confidence: string;
      warnings: string[];
      fields: {
        title: string | null;
        date: string | null;
        venue: string | null;
        deadlines: string[];
        instructions: string[];
      };
    };

    assert.equal(interp.confidence, 'uncertain');
    assert.equal(interp.fields.title, 'LIBRARY TIMINGS NOTICE');
    assert.equal(interp.fields.date, null);
    assert.equal(interp.fields.venue, null);
    assert.deepEqual(interp.fields.deadlines, []);
    assert.deepEqual(interp.fields.instructions, []);
    assert.ok(interp.warnings.length >= 1);
  });

  it('rejects blank or completely unreadable images with 422 without fabricating text', async () => {
    nextOcrResult = {
      rawText: '[UNREADABLE]',
      readability: 'unclear',
    };

    const bytes = makeJpegBytes(40);
    const { status, data } = await postJson(baseUrl, '/api/notices/scan', {
      filename: 'blank-wall.jpg',
      mimeType: 'image/jpeg',
      base64Data: toBase64(bytes),
      sizeBytes: bytes.byteLength,
    });

    assert.equal(status, 422);
    const errorObj = data.error as { code: string; message: string };
    assert.equal(errorObj.code, 'INVALID_REQUEST');
    assert.match(errorObj.message, /No readable text/i);
  });

  it('rejects unsupported formats, spoofed magic bytes, oversized images, and preserves 64kb limit on non-notice routes', async () => {
    // 1. Unsupported format (.pdf / .gif)
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); // %PDF-1.4
    const spoofed = await postJson(baseUrl, '/api/notices/scan', {
      filename: 'fake-notice.png',
      mimeType: 'image/png',
      base64Data: toBase64(pdfBytes),
      sizeBytes: pdfBytes.byteLength,
    });
    assert.equal(spoofed.status, 400);

    // 2. GIF rejected
    const gifRes = await postJson(baseUrl, '/api/notices/scan', {
      filename: 'anim.gif',
      mimeType: 'image/gif',
      base64Data: toBase64(makePngBytes()),
    });
    assert.equal(gifRes.status, 400);

    // 3. Oversized > 4 MB rejected with 413
    const oversizedBytes = makePngBytes(4 * 1024 * 1024 + 64);
    const tooLargeRes = await postJson(baseUrl, '/api/notices/scan', {
      filename: 'huge.png',
      mimeType: 'image/png',
      base64Data: toBase64(oversizedBytes),
      sizeBytes: oversizedBytes.byteLength,
    });
    assert.equal(tooLargeRes.status, 413);

    // 4. Scoped 6mb limit allows 100 KB PNG on /api/notices/scan while /api/assistant/ask still enforces 64kb
    nextOcrResult = {
      rawText: 'WORKSHOP NOTICE\nRobotics Lab orientation at 10:00 AM.',
      readability: 'clear',
    };
    nextInterpretationJson = JSON.stringify({
      title: 'WORKSHOP NOTICE',
      date: null,
      eventInfo: 'Robotics Lab orientation',
      venue: 'Robotics Lab',
      deadlines: [],
      instructions: [],
      summary: 'Robotics Lab orientation at 10:00 AM.',
    });
    const mediumPng = makePngBytes(100 * 1024);
    const okMedium = await postJson(baseUrl, '/api/notices/scan', {
      filename: 'medium-notice.png',
      mimeType: 'image/png',
      base64Data: toBase64(mediumPng),
      sizeBytes: mediumPng.byteLength,
    });
    assert.equal(okMedium.status, 200);

    const oversizedChat = await postJson(baseUrl, '/api/assistant/ask', {
      prompt: 'A'.repeat(80 * 1024),
    });
    assert.equal(oversizedChat.status, 413);
  });

  it('returns 503 when Gemini OCR credentials are unavailable and no adapter is injected', async () => {
    const noKeyApp = createApiApp({
      config: { ...TEST_CONFIG, hasGeminiKey: false },
    });
    const tmpServer = http.createServer(noKeyApp);
    await new Promise<void>((resolve) => tmpServer.listen(0, '127.0.0.1', () => resolve()));
    const addr = tmpServer.address() as AddressInfo;

    try {
      const bytes = makePngBytes();
      const res = await postJson(`http://127.0.0.1:${addr.port}`, '/api/notices/scan', {
        filename: 'notice.png',
        mimeType: 'image/png',
        base64Data: toBase64(bytes),
      });
      assert.equal(res.status, 503);
    } finally {
      await new Promise<void>((resolve, reject) =>
        tmpServer.close((err) => (err ? reject(err) : resolve())),
      );
    }
  });

  it('validates client image bytes, magic headers, path sanitization, and low-resolution checks', () => {
    const okPng = validateNoticeImageBytes({
      name: '../../exam_notice.png',
      type: 'image/png',
      size: 2048,
      headerBytes: makePngBytes(),
    });
    assert.equal(okPng.safeFilename, 'exam_notice.png');
    assert.equal(okPng.mimeType, 'image/png');

    assert.throws(
      () =>
        validateNoticeImageBytes({
          name: 'malicious.png',
          type: 'image/png',
          size: 1024,
          headerBytes: makeJpegBytes(),
        }),
      (err: unknown) => err instanceof NoticeScannerError && err.code === 'INVALID_IMAGE',
    );

    assert.throws(
      () =>
        validateNoticeImageBytes({
          name: 'vector.svg',
          type: 'image/svg+xml',
          size: 512,
          headerBytes: makePngBytes(),
        }),
      (err: unknown) =>
        err instanceof NoticeScannerError && err.code === 'UNSUPPORTED_FORMAT',
    );

    assert.throws(
      () =>
        validateNoticeImageBytes({
          name: 'huge.webp',
          type: 'image/webp',
          size: 5 * 1024 * 1024,
          headerBytes: makeWebpBytes(),
        }),
      (err: unknown) =>
        err instanceof NoticeScannerError && err.code === 'FILE_TOO_LARGE',
    );

    const lowRes = evaluateImageDimensions(160, 120);
    assert.equal(lowRes.isLowResolution, true);
    assert.ok(lowRes.warnings.length === 1);

    const crisp = evaluateImageDimensions(1200, 1600);
    assert.equal(crisp.isLowResolution, false);
    assert.equal(crisp.warnings.length, 0);
  });

  it('registers /notice-scanner route, preserves Stage 10 documents module, and enforces UI hygiene & DB isolation', () => {
    assert.ok(APP_ROUTES.some((r) => r.path === '/notice-scanner' && r.showInNav));
    assert.equal(findRouteDefinition('/notice-scanner')?.label, 'Notice Scanner');
    assert.equal(
      APP_ROUTES.some((r) => r.path.includes('admin') || r.path.includes('faculty')),
      false,
    );

    const uiFiles = [
      'src/services/noticeScanner/noticeImageValidator.ts',
      'src/services/noticeScanner/noticeImagePreprocessor.ts',
      'src/services/noticeScanner/noticeScannerService.ts',
      'src/components/notices/NoticeUploadDropzone.tsx',
      'src/components/notices/NoticeExtractionResult.tsx',
      'src/pages/NoticeScannerPage.tsx',
    ];

    for (const relPath of uiFiles) {
      const content = fs.readFileSync(path.resolve(relPath), 'utf8');
      assert.doesNotMatch(content, /\bwindow\.(?:alert|confirm|prompt)\s*\(/);
      assert.doesNotMatch(content, /\bdangerouslySetInnerHTML\b/);
      assert.doesNotMatch(content, /localStorage\.(?:setItem|getItem)/);
      assert.doesNotMatch(content, /AIzaSy/);
    }

    // Verify Stage 10 document ingestion module remains intact and isolated
    const docFiles = fs.readdirSync(path.resolve('server/documents'));
    for (const file of docFiles) {
      const content = fs.readFileSync(path.resolve('server/documents', file), 'utf8');
      assert.doesNotMatch(content, /notices\//);
    }

    // Verify ocrProcessor uses Gemini Interactions API correctly
    const ocrSrc = fs.readFileSync(path.resolve('server/notices/ocrProcessor.ts'), 'utf8');
    assert.match(ocrSrc, /interactions\.create/);
    assert.match(ocrSrc, /store:\s*false/);
    assert.match(ocrSrc, /aistudio-build/);

    const envSrc = fs.readFileSync(path.resolve('server/config/env.ts'), 'utf8');
    assert.match(envSrc, /MONGODB_URI/);
    assert.match(envSrc, /PINECONE_API_KEY/);
  });
});
