import type {
  DocumentCategory,
  DocumentStatus,
  EntityId,
  PineconeChunkMetadata,
} from '@/src/types';

/**
 * Provider-independent RAG domain contracts compatible with future
 * MongoDB Atlas + Pinecone integration (DATABASE_DESIGN.md §4.7–4.8).
 *
 * Live MongoDB and Pinecone are NOT connected in Stage 9.
 */

export interface RagDocument {
  id: EntityId;
  collegeId: EntityId;
  title: string;
  category: DocumentCategory;
  version: string | number;
  status: DocumentStatus;
}

export interface RagChunk {
  id: string;
  text: string;
  metadata: PineconeChunkMetadata;
}

export interface RagQueryInput {
  question: string;
  collegeId?: EntityId | null;
  category?: DocumentCategory;
  topK?: number;
  minScore?: number;
  recentMessages?: Array<{ sender: 'user' | 'assistant'; content: string }>;
  preferredLanguage?: string;
}

export interface ProcessedRagQuery {
  rawQuery: string;
  normalizedQuery: string;
  tokens: string[];
  collegeId: EntityId;
  category?: DocumentCategory;
  topK: number;
  minScore: number;
}

export interface RetrievedRagChunk {
  id: string;
  score: number;
  text: string;
  documentTitle: string;
  metadata: PineconeChunkMetadata;
}

/**
 * Internal source attribution metadata preserved deterministically from
 * retrieved chunks for traceability, debugging, and quality evaluation.
 *
 * Per PRD FR-10 and TECHNICAL_SPECIFICATIONS.md §8.5, student-facing message
 * text does NOT display citations or page numbers.
 */
export interface RagSourceAttribution {
  documentId: EntityId;
  documentTitle: string;
  sourceFilename?: string;
  category: DocumentCategory;
  chunkId: string;
  collegeId: EntityId;
  score: number;
  version: string | number;
  page?: number;
  section?: string;
}

export interface PreparedRagContext {
  hasEvidence: boolean;
  contextBlock: string;
  chunks: RetrievedRagChunk[];
  sources: RagSourceAttribution[];
  totalChars: number;
}

/**
 * Database-provider-independent retrieval boundary.
 * Stage 9 provides an in-memory mock adapter reusing existing repository fixtures.
 * Future stages can swap in a Pinecone-backed adapter without changing orchestration.
 */
export interface RagRetrievalAdapter {
  readonly providerName: string;
  retrieve(query: ProcessedRagQuery): Promise<RetrievedRagChunk[]>;
}

export interface RagAnswerResponse {
  found: boolean;
  content: string;
  messageType: 'rag';
  language: string;
  hasEvidence: boolean;
  sourceCount: number;
  attribution: RagSourceAttribution[];
}
