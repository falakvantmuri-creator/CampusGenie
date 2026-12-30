import crypto from 'node:crypto';
import type { Db } from 'mongodb';
import type {
  DocumentCategory,
  DocumentRecord,
  DocumentStatus,
  EntityId,
} from '@/src/types';
import { COLLECTIONS, type DocumentMetadataStore } from '../types';
import { assertSafeEntityId, isSafeEntityId } from './shared';

interface DocumentDoc {
  _id: string;
  collegeId: string;
  documentName: string;
  category: DocumentCategory;
  fileType: string;
  storageKey: string;
  version: string | number;
  status: DocumentStatus;
  vectorIds?: string[];
  chunkCount?: number;
  lastError?: string;
  uploadedAt: string;
  processedAt?: string;
  updatedAt: string;
}

function toDocumentRecord(doc: DocumentDoc): DocumentRecord {
  return {
    id: doc._id,
    collegeId: doc.collegeId,
    documentName: doc.documentName,
    category: doc.category,
    fileType: doc.fileType,
    storageKey: doc.storageKey,
    version: doc.version,
    status: doc.status,
    ...(doc.vectorIds ? { vectorIds: doc.vectorIds } : {}),
    ...(doc.chunkCount !== undefined ? { chunkCount: doc.chunkCount } : {}),
    ...(doc.lastError ? { lastError: doc.lastError } : {}),
    uploadedAt: doc.uploadedAt,
    ...(doc.processedAt ? { processedAt: doc.processedAt } : {}),
    updatedAt: doc.updatedAt,
  };
}

export function createMongoDocumentRepository(db: Db): DocumentMetadataStore {
  const col = db.collection<DocumentDoc>(COLLECTIONS.documents);

  return {
    async listByCollege(
      collegeId: EntityId,
      category?: DocumentCategory,
    ): Promise<DocumentRecord[]> {
      if (!isSafeEntityId(collegeId)) return [];
      const filter: Record<string, unknown> = {
        collegeId: collegeId.trim(),
        status: { $ne: 'inactive' },
      };
      if (category) {
        filter.category = category;
      }
      const docs = await col.find(filter).sort({ updatedAt: -1 }).toArray();
      return docs.map(toDocumentRecord);
    },

    async getById(
      id: EntityId,
      collegeId: EntityId,
    ): Promise<DocumentRecord | null> {
      if (!isSafeEntityId(id) || !isSafeEntityId(collegeId)) return null;
      const doc = await col.findOne({
        _id: id.trim(),
        collegeId: collegeId.trim(),
      });
      return doc ? toDocumentRecord(doc) : null;
    },

    async recordMetadata(input): Promise<DocumentRecord> {
      const safeCollegeId = assertSafeEntityId(input.collegeId, 'college ID');
      const safeDocId = input.id
        ? assertSafeEntityId(input.id, 'document ID')
        : `doc-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      const doc: DocumentDoc = {
        _id: safeDocId,
        collegeId: safeCollegeId,
        documentName: input.documentName.trim(),
        category: input.category,
        fileType: input.fileType,
        storageKey: input.storageKey,
        version: input.version ?? '1.0',
        status: input.status,
        ...(input.vectorIds ? { vectorIds: input.vectorIds } : {}),
        ...(input.chunkCount !== undefined ? { chunkCount: input.chunkCount } : {}),
        ...(input.lastError ? { lastError: input.lastError } : {}),
        uploadedAt: now,
        ...(input.processedAt ? { processedAt: input.processedAt } : {}),
        updatedAt: now,
      };
      await col.insertOne(doc);
      return toDocumentRecord(doc);
    },

    async updateStatus(id, collegeId, patch): Promise<DocumentRecord | null> {
      if (!isSafeEntityId(id) || !isSafeEntityId(collegeId)) return null;
      const $set: Record<string, unknown> = {
        updatedAt: new Date().toISOString(),
      };
      const $unset: Record<string, ''> = {};

      if (patch.status !== undefined) $set.status = patch.status;
      if (patch.documentName !== undefined) $set.documentName = patch.documentName.trim();
      if (patch.fileType !== undefined) $set.fileType = patch.fileType;
      if (patch.storageKey !== undefined) $set.storageKey = patch.storageKey;
      if (patch.version !== undefined) $set.version = patch.version;
      if (patch.processedAt !== undefined) $set.processedAt = patch.processedAt;
      if (patch.vectorIds !== undefined) $set.vectorIds = patch.vectorIds;
      if (patch.chunkCount !== undefined) $set.chunkCount = patch.chunkCount;
      if (patch.lastError !== undefined) {
        if (patch.lastError === '') {
          $unset.lastError = '';
        } else {
          $set.lastError = patch.lastError;
        }
      }

      const updateOp: Record<string, unknown> = { $set };
      if (Object.keys($unset).length > 0) {
        updateOp.$unset = $unset;
      }

      const updated = await col.findOneAndUpdate(
        { _id: id.trim(), collegeId: collegeId.trim() },
        updateOp,
        { returnDocument: 'after' },
      );
      return updated ? toDocumentRecord(updated) : null;
    },
  };
}
