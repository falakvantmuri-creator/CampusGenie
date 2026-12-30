import crypto from 'node:crypto';
import type { Db } from 'mongodb';
import { DEMO_USER_ID } from '@/src/repositories/mockDatabaseData';
import type {
  CampusEvent,
  CollegeMembership,
  EntityId,
  EventStatus,
  SavedEvent,
} from '@/src/types';
import type { EventCatalogAdapter } from '../../events/types';
import { COLLECTIONS, type SavedEventStore } from '../types';
import { assertSafeEntityId, isSafeEntityId } from './shared';

interface CollegeDoc {
  _id: string;
  name: string;
  slug: string;
  status: 'active' | 'inactive';
}

interface MembershipDoc {
  _id: string;
  userId: string;
  collegeId: string;
  status: CollegeMembership['status'];
}

interface EventDoc {
  _id: string;
  collegeId: string;
  title: string;
  category: string;
  description: string;
  startAt: string;
  endAt?: string;
  venue?: string;
  status: EventStatus;
  registrationUrl?: string;
  createdAt: string;
  updatedAt: string;
}

interface SavedEventDoc {
  _id: string;
  userId: string;
  eventId: string;
  savedAt: string;
}

function toCampusEvent(doc: EventDoc): CampusEvent {
  return {
    id: doc._id,
    collegeId: doc.collegeId,
    title: doc.title,
    category: doc.category,
    description: doc.description,
    startAt: doc.startAt,
    ...(doc.endAt ? { endAt: doc.endAt } : {}),
    ...(doc.venue ? { venue: doc.venue } : {}),
    status: doc.status,
    ...(doc.registrationUrl ? { registrationUrl: doc.registrationUrl } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function toSavedEvent(doc: SavedEventDoc): SavedEvent {
  return {
    id: doc._id,
    userId: doc.userId,
    eventId: doc.eventId,
    savedAt: doc.savedAt,
  };
}

export function createMongoEventRepositories(db: Db): {
  eventAdapter: EventCatalogAdapter;
  savedEventStore: SavedEventStore;
} {
  const collegesCol = db.collection<CollegeDoc>(COLLECTIONS.colleges);
  const membershipsCol = db.collection<MembershipDoc>(
    COLLECTIONS.collegeMemberships,
  );
  const eventsCol = db.collection<EventDoc>(COLLECTIONS.events);
  const savedEventsCol = db.collection<SavedEventDoc>(COLLECTIONS.savedEvents);

  const eventAdapter: EventCatalogAdapter = {
    async resolveCollegeId(
      userId: EntityId = DEMO_USER_ID,
    ): Promise<EntityId | null> {
      if (!isSafeEntityId(userId)) return null;
      const membership = await membershipsCol.findOne({
        userId: userId.trim(),
        status: 'active',
      });
      if (membership?.collegeId) {
        return membership.collegeId;
      }
      // Fall back to first active college only for unauthenticated demo browse
      if (userId === DEMO_USER_ID) {
        const defaultCollege = await collegesCol.findOne({ status: 'active' });
        return defaultCollege?._id ?? null;
      }
      return null;
    },

    async getCollegeName(collegeId: EntityId): Promise<string | undefined> {
      if (!isSafeEntityId(collegeId)) return undefined;
      const college = await collegesCol.findOne(
        { _id: collegeId.trim() },
        { projection: { name: 1 } },
      );
      return college?.name;
    },

    async listRawByCollege(collegeId: EntityId): Promise<CampusEvent[]> {
      if (!isSafeEntityId(collegeId)) return [];
      const docs = await eventsCol
        .find({ collegeId: collegeId.trim() })
        .sort({ startAt: 1 })
        .toArray();
      return docs.map(toCampusEvent);
    },

    async getRawById(
      id: EntityId,
      collegeId: EntityId,
    ): Promise<CampusEvent | null> {
      if (!isSafeEntityId(id) || !isSafeEntityId(collegeId)) return null;
      const doc = await eventsCol.findOne({
        _id: id.trim(),
        collegeId: collegeId.trim(),
      });
      return doc ? toCampusEvent(doc) : null;
    },
  };

  const savedEventStore: SavedEventStore = {
    async listByUserId(userId: EntityId): Promise<SavedEvent[]> {
      if (!isSafeEntityId(userId)) return [];
      const docs = await savedEventsCol
        .find({ userId: userId.trim() })
        .sort({ savedAt: -1 })
        .toArray();
      return docs.map(toSavedEvent);
    },

    async save(userId: EntityId, eventId: EntityId): Promise<SavedEvent> {
      const safeUserId = assertSafeEntityId(userId, 'user ID');
      const safeEventId = assertSafeEntityId(eventId, 'event ID');
      const now = new Date().toISOString();

      const saved = await savedEventsCol.findOneAndUpdate(
        { userId: safeUserId, eventId: safeEventId },
        {
          $setOnInsert: {
            _id: `saved-${crypto.randomUUID()}`,
            userId: safeUserId,
            eventId: safeEventId,
            savedAt: now,
          },
        },
        { upsert: true, returnDocument: 'after' },
      );

      if (!saved) {
        throw new Error('Failed to save event.');
      }
      return toSavedEvent(saved);
    },

    async remove(userId: EntityId, eventId: EntityId): Promise<boolean> {
      if (!isSafeEntityId(userId) || !isSafeEntityId(eventId)) return false;
      const res = await savedEventsCol.deleteOne({
        userId: userId.trim(),
        eventId: eventId.trim(),
      });
      return res.deletedCount > 0;
    },
  };

  return { eventAdapter, savedEventStore };
}
