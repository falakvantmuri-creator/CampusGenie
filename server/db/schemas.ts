import type { Db, IndexDescription } from 'mongodb';
import {
  MOCK_COLLEGES,
  MOCK_DOCUMENTS,
  MOCK_EVENTS,
} from '@/src/repositories/mockDatabaseData';
import { COLLECTIONS, type CollectionName } from './types';

interface CollectionDefinition {
  name: CollectionName;
  validator: Record<string, unknown>;
  indexes: IndexDescription[];
}

export const DATABASE_COLLECTION_DEFINITIONS: readonly CollectionDefinition[] = [
  {
    name: COLLECTIONS.users,
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'email', 'authProvider', 'accountStatus', 'createdAt', 'updatedAt'],
        properties: {
          _id: { bsonType: 'string' },
          email: { bsonType: 'string', minLength: 3, maxLength: 254 },
          authProvider: { enum: ['password', 'google'] },
          passwordHash: { bsonType: 'string' },
          googleSubject: { bsonType: 'string' },
          accountStatus: {
            enum: ['active', 'pending_verification', 'disabled', 'deletion_pending'],
          },
          createdAt: { bsonType: 'string' },
          updatedAt: { bsonType: 'string' },
        },
      },
    },
    indexes: [{ key: { email: 1 }, name: 'uniq_users_email', unique: true }],
  },
  {
    name: COLLECTIONS.studentProfiles,
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'userId', 'fullName', 'createdAt', 'updatedAt'],
        properties: {
          _id: { bsonType: 'string' },
          userId: { bsonType: 'string' },
          fullName: { bsonType: 'string', minLength: 1, maxLength: 120 },
          profileImageUrl: { bsonType: 'string', maxLength: 500 },
          preferredLanguage: { enum: ['en', 'hi', 'kn'] },
          createdAt: { bsonType: 'string' },
          updatedAt: { bsonType: 'string' },
        },
      },
    },
    indexes: [{ key: { userId: 1 }, name: 'uniq_profile_userId', unique: true }],
  },
  {
    name: COLLECTIONS.colleges,
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'name', 'slug', 'status', 'createdAt', 'updatedAt'],
        properties: {
          _id: { bsonType: 'string' },
          name: { bsonType: 'string' },
          slug: { bsonType: 'string' },
          status: { enum: ['active', 'inactive'] },
          createdAt: { bsonType: 'string' },
          updatedAt: { bsonType: 'string' },
        },
      },
    },
    indexes: [{ key: { slug: 1 }, name: 'uniq_college_slug', unique: true }],
  },
  {
    name: COLLECTIONS.collegeMemberships,
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'userId', 'collegeId', 'status', 'associationMethod', 'createdAt', 'updatedAt'],
        properties: {
          _id: { bsonType: 'string' },
          userId: { bsonType: 'string' },
          collegeId: { bsonType: 'string' },
          status: { enum: ['pending', 'active', 'revoked'] },
          associationMethod: { bsonType: 'string' },
          createdAt: { bsonType: 'string' },
          updatedAt: { bsonType: 'string' },
        },
      },
    },
    indexes: [
      { key: { userId: 1, collegeId: 1 }, name: 'idx_membership_user_college' },
      { key: { userId: 1, status: 1 }, name: 'idx_membership_user_status' },
    ],
  },
  {
    name: COLLECTIONS.conversations,
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'userId', 'title', 'status', 'createdAt', 'updatedAt'],
        properties: {
          _id: { bsonType: 'string' },
          userId: { bsonType: 'string' },
          title: { bsonType: 'string', minLength: 1, maxLength: 160 },
          status: { enum: ['active', 'archived', 'deleted'] },
          createdAt: { bsonType: 'string' },
          updatedAt: { bsonType: 'string' },
        },
      },
    },
    indexes: [{ key: { userId: 1, updatedAt: -1 }, name: 'idx_conversations_user_updated' }],
  },
  {
    name: COLLECTIONS.messages,
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'conversationId', 'userId', 'sender', 'content', 'messageType', 'status', 'createdAt'],
        properties: {
          _id: { bsonType: 'string' },
          conversationId: { bsonType: 'string' },
          userId: { bsonType: 'string' },
          sender: { enum: ['user', 'assistant'] },
          content: { bsonType: 'string', minLength: 1 },
          messageType: { enum: ['general', 'rag', 'study-plan', 'event'] },
          language: { bsonType: 'string' },
          status: { enum: ['pending', 'completed', 'failed'] },
          createdAt: { bsonType: 'string' },
        },
      },
    },
    indexes: [{ key: { conversationId: 1, userId: 1, createdAt: 1 }, name: 'idx_messages_conv_user_created' }],
  },
  {
    name: COLLECTIONS.documents,
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'collegeId', 'documentName', 'category', 'fileType', 'storageKey', 'status', 'uploadedAt', 'updatedAt'],
        properties: {
          _id: { bsonType: 'string' },
          collegeId: { bsonType: 'string' },
          documentName: { bsonType: 'string' },
          category: {
            enum: ['handbook', 'syllabus', 'calendar', 'exam_schedule', 'notice', 'circular', 'subject_material'],
          },
          fileType: { bsonType: 'string' },
          storageKey: { bsonType: 'string' },
          status: { enum: ['pending', 'processing', 'approved', 'failed', 'inactive'] },
          vectorIds: { bsonType: 'array' },
          chunkCount: { bsonType: ['int', 'double', 'number'] },
          lastError: { bsonType: 'string', maxLength: 500 },
          uploadedAt: { bsonType: 'string' },
          processedAt: { bsonType: 'string' },
          updatedAt: { bsonType: 'string' },
        },
      },
    },
    indexes: [{ key: { collegeId: 1, status: 1, category: 1 }, name: 'idx_documents_college_status_cat' }],
  },
  {
    name: COLLECTIONS.studyPlans,
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'userId', 'title', 'subjects', 'schedule', 'status', 'createdAt', 'updatedAt'],
        properties: {
          _id: { bsonType: 'string' },
          userId: { bsonType: 'string' },
          title: { bsonType: 'string', minLength: 1, maxLength: 160 },
          subjects: { bsonType: 'array' },
          examDates: { bsonType: 'array' },
          availability: { bsonType: 'array' },
          goals: { bsonType: 'array' },
          schedule: { bsonType: 'array' },
          status: { enum: ['active', 'completed', 'archived'] },
          createdAt: { bsonType: 'string' },
          updatedAt: { bsonType: 'string' },
        },
      },
    },
    indexes: [{ key: { userId: 1, updatedAt: -1 }, name: 'idx_study_plans_user_updated' }],
  },
  {
    name: COLLECTIONS.events,
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'collegeId', 'title', 'category', 'description', 'startAt', 'status', 'createdAt', 'updatedAt'],
        properties: {
          _id: { bsonType: 'string' },
          collegeId: { bsonType: 'string' },
          title: { bsonType: 'string' },
          category: { bsonType: 'string' },
          description: { bsonType: 'string' },
          startAt: { bsonType: 'string' },
          endAt: { bsonType: 'string' },
          venue: { bsonType: 'string' },
          status: { enum: ['draft', 'published', 'cancelled', 'completed'] },
          registrationUrl: { bsonType: 'string' },
          createdAt: { bsonType: 'string' },
          updatedAt: { bsonType: 'string' },
        },
      },
    },
    indexes: [{ key: { collegeId: 1, startAt: 1, status: 1 }, name: 'idx_events_college_start_status' }],
  },
  {
    name: COLLECTIONS.savedEvents,
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'userId', 'eventId', 'savedAt'],
        properties: {
          _id: { bsonType: 'string' },
          userId: { bsonType: 'string' },
          eventId: { bsonType: 'string' },
          savedAt: { bsonType: 'string' },
        },
      },
    },
    indexes: [{ key: { userId: 1, eventId: 1 }, name: 'uniq_saved_event_user_event', unique: true }],
  },
  {
    name: COLLECTIONS.feedback,
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        required: ['_id', 'userId', 'createdAt'],
        properties: {
          _id: { bsonType: 'string' },
          userId: { bsonType: 'string' },
          conversationId: { bsonType: 'string' },
          messageId: { bsonType: 'string' },
          rating: { bsonType: ['int', 'double', 'number'] },
          comment: { bsonType: 'string', maxLength: 1000 },
          createdAt: { bsonType: 'string' },
        },
      },
    },
    indexes: [{ key: { userId: 1, createdAt: -1 }, name: 'idx_feedback_user_created' }],
  },
];

export async function ensureDatabaseSchema(db: Db): Promise<void> {
  const existingCollections = await db.listCollections({}, { nameOnly: true }).toArray();
  const existingNames = new Set(existingCollections.map((c) => c.name));

  for (const def of DATABASE_COLLECTION_DEFINITIONS) {
    if (!existingNames.has(def.name)) {
      await db.createCollection(def.name, {
        validator: def.validator,
        validationLevel: 'moderate',
      });
    } else {
      await db.command({
        collMod: def.name,
        validator: def.validator,
        validationLevel: 'moderate',
      });
    }

    if (def.indexes.length > 0) {
      await db.collection(def.name).createIndexes(def.indexes);
    }
  }
}

/**
 * Seeds documented non-sensitive campus catalog records (colleges, published events,
 * approved document metadata) only when those collections are completely empty.
 * Never seeds plaintext or hardcoded user passwords.
 */
type SeedMongoDoc = { _id: string } & Record<string, unknown>;

export async function seedDatabaseDefaultsIfEmpty(db: Db): Promise<void> {
  const collegesCol = db.collection<SeedMongoDoc>(COLLECTIONS.colleges);
  if ((await collegesCol.countDocuments({})) === 0) {
    await collegesCol.insertMany(
      MOCK_COLLEGES.map(({ id, ...rest }) => ({ _id: id, ...rest })),
    );
  }

  const eventsCol = db.collection<SeedMongoDoc>(COLLECTIONS.events);
  if ((await eventsCol.countDocuments({})) === 0) {
    await eventsCol.insertMany(
      MOCK_EVENTS.map(({ id, ...rest }) => ({ _id: id, ...rest })),
    );
  }

  const documentsCol = db.collection<SeedMongoDoc>(COLLECTIONS.documents);
  if ((await documentsCol.countDocuments({})) === 0) {
    await documentsCol.insertMany(
      MOCK_DOCUMENTS.map(({ id, ...rest }) => ({ _id: id, ...rest })),
    );
  }
}
