import type { DocumentCategory, EntityId } from '@/src/types';
import type { SupportedEmbeddingModel } from '../config/env';

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export interface EmbeddingBatchRequest {
  model: SupportedEmbeddingModel;
  texts: string[];
  taskType: EmbeddingTaskType;
  dimensions: number;
  title?: string;
  signal?: AbortSignal;
}

export interface EmbeddingBatchResult {
  vectors: number[][];
  model: SupportedEmbeddingModel;
  dimensions: number;
}

/**
 * Dependency-injection boundary for Gemini vector embedding generation.
 */
export interface EmbeddingClientAdapter {
  embedTexts(request: EmbeddingBatchRequest): Promise<EmbeddingBatchResult>;
}

export interface PineconeRecordMetadata {
  [key: string]: string | number | boolean | Array<string>;
  collegeId: EntityId;
  documentId: EntityId;
  chunkId: string;
  category: DocumentCategory;
  documentTitle: string;
  sourceFilename: string;
  documentVersion: string;
  status: 'active' | 'inactive';
  text: string;
}

export interface PreparedPineconeVector {
  id: string;
  values: number[];
  metadata: PineconeRecordMetadata & {
    page?: number;
    section?: string;
    chunkIndex?: number;
  };
}
