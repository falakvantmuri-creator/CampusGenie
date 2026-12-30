import { AiOrchestrationError } from '../ai/errors';

/**
 * Validates and L2-normalizes embedding vectors while enforcing exact index
 * dimensionality compatibility with Pinecone.
 */
export function validateAndNormalizeEmbeddingVector(
  vector: unknown,
  expectedDimensions: number,
  indexLabel = 0,
): number[] {
  if (!Array.isArray(vector) || vector.length === 0) {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      `Embedding vector #${indexLabel + 1} is empty or invalid.`,
      { status: 502 },
    );
  }

  if (vector.length !== expectedDimensions) {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      `Embedding dimension mismatch: expected ${expectedDimensions}, received ${vector.length}.`,
      { status: 502 },
    );
  }

  let squaredNorm = 0;
  const cleaned: number[] = new Array(vector.length);

  for (let i = 0; i < vector.length; i += 1) {
    const val = vector[i];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      throw new AiOrchestrationError(
        'INVALID_AI_RESPONSE',
        `Embedding vector #${indexLabel + 1} contains non-finite values.`,
        { status: 502 },
      );
    }
    cleaned[i] = val;
    squaredNorm += val * val;
  }

  if (squaredNorm <= 0) {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      `Embedding vector #${indexLabel + 1} has zero magnitude.`,
      { status: 502 },
    );
  }

  const norm = Math.sqrt(squaredNorm);
  return cleaned.map((val) => Number((val / norm).toFixed(8)));
}

export function validateEmbeddingBatch(
  vectors: unknown[],
  expectedCount: number,
  expectedDimensions: number,
): number[][] {
  if (!Array.isArray(vectors) || vectors.length !== expectedCount) {
    throw new AiOrchestrationError(
      'INVALID_AI_RESPONSE',
      `Embedding response count mismatch: expected ${expectedCount}, received ${Array.isArray(vectors) ? vectors.length : 0}.`,
      { status: 502 },
    );
  }

  return vectors.map((vec, index) =>
    validateAndNormalizeEmbeddingVector(vec, expectedDimensions, index),
  );
}
