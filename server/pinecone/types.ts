import type { PreparedPineconeVector } from '../embeddings/types';

export interface PineconeHealthStatus {
  configured: boolean;
  connected: boolean;
  indexName: string;
  expectedDimensions: number;
  actualDimensions?: number;
  dimensionsMatched?: boolean;
  totalVectorCount?: number;
  error?: string;
  schemaMode?: 'vector' | 'documents';
  embedModel?: string;
  embedField?: string;
}

export interface PineconeDocumentSchemaInfo {
  embedField: string;
  embedModel?: string;
  embedDimension?: number;
  textFields: string[];
  titleField?: string;
  defaultNamespace: string;
  populatedNamespaces: string[];
}

export interface PineconeDocumentMatch {
  id: string;
  score: number;
  fields: Record<string, unknown>;
  namespace: string;
}

export interface PineconeQueryFilter {
  collegeId: { $eq: string };
  status: { $eq: 'active' | 'inactive' };
  category?: { $eq: string };
  documentId?: { $eq: string };
}

export interface PineconeScoredMatch {
  id: string;
  score: number;
  metadata?: Record<string, unknown>;
}

/**
 * Provider-independent Pinecone vector-store boundary.
 * Production uses `@pinecone-database/pinecone`; tests can supply an in-memory implementation.
 */
export interface PineconeVectorStoreAdapter {
  readonly indexName: string;
  upsertVectors(params: {
    namespace: string;
    vectors: PreparedPineconeVector[];
  }): Promise<void>;
  queryVectors(params: {
    namespace: string;
    vector: number[];
    topK: number;
    filter: PineconeQueryFilter;
  }): Promise<PineconeScoredMatch[]>;
  getDocumentSchema?(): Promise<PineconeDocumentSchemaInfo | null>;
  searchDocuments?(params: {
    namespace: string;
    query: string;
    topK: number;
    filter?: Record<string, unknown>;
  }): Promise<{
    matches: PineconeDocumentMatch[];
    schema: PineconeDocumentSchemaInfo;
  }>;
  deleteVectorsByIds(params: {
    namespace: string;
    ids: string[];
  }): Promise<void>;
  deleteVectorsByDocument(params: {
    namespace: string;
    collegeId: string;
    documentId: string;
    ids?: string[];
  }): Promise<void>;
}

export interface PineconeIndexManager {
  readonly indexName: string;
  readonly expectedDimensions: number;
  verifyConnection(): Promise<PineconeHealthStatus>;
  pingHealth(): Promise<PineconeHealthStatus>;
  getVectorStore(): PineconeVectorStoreAdapter;
  close(): Promise<void>;
}
