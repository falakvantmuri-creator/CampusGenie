import {
  DEFAULT_MAX_FILE_SIZE_BYTES,
  DocumentProcessingError,
  SUPPORTED_DOCUMENT_FORMATS,
  SUPPORTED_MIME_TYPES,
  type DocumentInputFile,
  type SupportedDocumentFormat,
  type ValidatedDocumentFile,
} from './types';

/**
 * Magic-byte signatures of binary/executable/archive formats that must never
 * pass validation even if renamed to `.txt` or `.md`.
 */
const DISALLOWED_SIGNATURES: ReadonlyArray<{ label: string; bytes: readonly number[] }> = [
  { label: 'PDF', bytes: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  { label: 'ZIP/Office archive', bytes: [0x50, 0x4b, 0x03, 0x04] }, // PK..
  { label: 'PNG image', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { label: 'JPEG image', bytes: [0xff, 0xd8, 0xff] },
  { label: 'GIF image', bytes: [0x47, 0x49, 0x46, 0x38] },
  { label: 'ELF binary', bytes: [0x7f, 0x45, 0x4c, 0x46] },
  { label: 'Windows executable', bytes: [0x4d, 0x5a] }, // MZ
  { label: 'GZIP archive', bytes: [0x1f, 0x8b] },
  { label: 'RAR archive', bytes: [0x52, 0x61, 0x72, 0x21] },
];

const utf8FatalDecoder = new TextDecoder('utf-8', { fatal: true });

export function sanitizeFilename(rawName: string): string {
  // Strip any directory path components (Unix or Windows) without exposing server paths.
  const base = rawName.split(/[\\/]/).pop() ?? '';
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .replace(/\.\.+/g, '.')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new DocumentProcessingError(
      'INVALID_DOCUMENT',
      'Invalid document filename.',
    );
  }

  return cleaned.slice(0, 180);
}

function extractExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx <= 0 || idx === filename.length - 1) return '';
  return filename.slice(idx + 1).toLowerCase();
}

function matchesSignature(bytes: Uint8Array, signature: readonly number[]): boolean {
  if (bytes.length < signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) return false;
  }
  return true;
}

function inspectTextContentSafety(bytes: Uint8Array): void {
  for (const sig of DISALLOWED_SIGNATURES) {
    if (matchesSignature(bytes, sig.bytes)) {
      throw new DocumentProcessingError(
        'BINARY_OR_SPOOFED_FILE',
        `File content appears to be ${sig.label}, which does not match an approved plain-text format. Supported formats: ${SUPPORTED_DOCUMENT_FORMATS.join(', ')}.`,
      );
    }
  }

  let controlCount = 0;
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b === 0x00) {
      throw new DocumentProcessingError(
        'BINARY_OR_SPOOFED_FILE',
        'Binary file content is not allowed for text document processing.',
      );
    }
    if (b < 0x09 || (b > 0x0d && b < 0x20)) {
      controlCount += 1;
    }
  }

  if (bytes.length > 0 && controlCount / bytes.length > 0.05) {
    throw new DocumentProcessingError(
      'BINARY_OR_SPOOFED_FILE',
      'File contains excessive non-text control bytes and cannot be processed safely.',
    );
  }

  try {
    utf8FatalDecoder.decode(bytes);
  } catch {
    throw new DocumentProcessingError(
      'BINARY_OR_SPOOFED_FILE',
      'File must contain valid UTF-8 encoded text.',
    );
  }
}

export interface ValidateDocumentOptions {
  maxFileSizeBytes?: number;
}

/**
 * Validates document filename, extension, declared MIME type, size limit,
 * magic-byte signatures, and strict UTF-8 decoding. Never trusts extensions alone.
 */
export function validateDocumentFile(
  input: DocumentInputFile,
  options: ValidateDocumentOptions = {},
): ValidatedDocumentFile {
  const maxBytes = options.maxFileSizeBytes ?? DEFAULT_MAX_FILE_SIZE_BYTES;

  if (!input || typeof input !== 'object') {
    throw new DocumentProcessingError('INVALID_DOCUMENT', 'Document input is required.');
  }
  if (typeof input.filename !== 'string' || !input.filename.trim()) {
    throw new DocumentProcessingError('INVALID_DOCUMENT', 'Document filename is required.');
  }
  if (typeof input.mimeType !== 'string' || !input.mimeType.trim()) {
    throw new DocumentProcessingError('INVALID_DOCUMENT', 'Document MIME type is required.');
  }
  if (!(input.content instanceof Uint8Array)) {
    throw new DocumentProcessingError(
      'INVALID_DOCUMENT',
      'Document content must be a binary buffer.',
    );
  }

  const safeFilename = sanitizeFilename(input.filename);
  const actualSize = input.content.byteLength;

  if (actualSize === 0 || input.sizeBytes === 0) {
    throw new DocumentProcessingError('EMPTY_DOCUMENT', 'The document file is empty.');
  }

  if (actualSize > maxBytes || (input.sizeBytes !== undefined && input.sizeBytes > maxBytes)) {
    throw new DocumentProcessingError(
      'FILE_TOO_LARGE',
      `Document exceeds the maximum allowed size of ${Math.round(maxBytes / 1024)} KB.`,
      413,
    );
  }

  const ext = extractExtension(safeFilename);
  if (!(SUPPORTED_DOCUMENT_FORMATS as readonly string[]).includes(ext)) {
    throw new DocumentProcessingError(
      'UNSUPPORTED_FORMAT',
      `Unsupported document format "${ext || 'unknown'}". Stage 10 supports only: ${SUPPORTED_DOCUMENT_FORMATS.join(', ')} (PDF/DOCX parsing and OCR are deferred).`,
    );
  }

  const format = ext as SupportedDocumentFormat;
  const normalizedMime = input.mimeType.split(';')[0].trim().toLowerCase();
  if (!SUPPORTED_MIME_TYPES[format].includes(normalizedMime)) {
    throw new DocumentProcessingError(
      'UNSUPPORTED_FORMAT',
      `MIME type "${normalizedMime}" does not match supported ".${format}" files.`,
    );
  }

  inspectTextContentSafety(input.content);

  return {
    safeFilename,
    format,
    mimeType: normalizedMime,
    sizeBytes: actualSize,
    bytes: input.content,
  };
}
