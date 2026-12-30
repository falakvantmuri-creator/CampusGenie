import { AiOrchestrationError } from '../ai/errors';

const DEFAULT_MAX_EMBED_TEXT_CHARS = 8000;

function stripUnsafeControlChars(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

/**
 * Normalizes and validates text prior to embedding generation so empty or
 * malformed chunks/queries never hit Gemini or produce noisy vectors.
 */
export function prepareEmbeddingText(
  rawText: unknown,
  options: { maxChars?: number; label?: string } = {},
): string {
  const label = options.label ?? 'Text';
  const maxChars = options.maxChars ?? DEFAULT_MAX_EMBED_TEXT_CHARS;

  if (typeof rawText !== 'string') {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `${label} for embedding must be a string.`,
      { status: 400 },
    );
  }

  const normalized = stripUnsafeControlChars(rawText)
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      `${label} for embedding cannot be empty.`,
      { status: 400 },
    );
  }

  return normalized.length > maxChars
    ? normalized.slice(0, maxChars).trimEnd()
    : normalized;
}

export function prepareEmbeddingBatch(
  texts: unknown[],
  options: { maxChars?: number } = {},
): string[] {
  if (!Array.isArray(texts) || texts.length === 0) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'At least one text segment is required to generate embeddings.',
      { status: 400 },
    );
  }

  return texts.map((text, index) =>
    prepareEmbeddingText(text, {
      maxChars: options.maxChars,
      label: `Chunk text #${index + 1}`,
    }),
  );
}
