import {
  DEMO_USER_ID,
  MOCK_COLLEGE_MEMBERSHIPS,
  MOCK_COLLEGES,
  MOCK_EVENTS,
} from '@/src/repositories/mockDatabaseData';
import type { CampusEvent, EntityId } from '@/src/types';
import type { EventCatalogAdapter } from './types';

/**
 * In-memory mock implementation of EventCatalogAdapter backed strictly by
 * the project's documented seed records. Ready to swap with MongoDB Atlas later.
 */
export function createMockEventCatalogAdapter(
  options?: {
    events?: CampusEvent[];
    colleges?: typeof MOCK_COLLEGES;
    memberships?: typeof MOCK_COLLEGE_MEMBERSHIPS;
  },
): EventCatalogAdapter {
  const events = options?.events ?? MOCK_EVENTS;
  const colleges = options?.colleges ?? MOCK_COLLEGES;
  const memberships = options?.memberships ?? MOCK_COLLEGE_MEMBERSHIPS;

  return {
    async resolveCollegeId(userId: EntityId = DEMO_USER_ID): Promise<EntityId | null> {
      const active = memberships.find(
        (item) => item.userId === userId && item.status === 'active',
      );
      return active?.collegeId ?? null;
    },

    async getCollegeName(collegeId: EntityId): Promise<string | undefined> {
      return colleges.find((college) => college.id === collegeId)?.name;
    },

    async listRawByCollege(collegeId: EntityId): Promise<CampusEvent[]> {
      return events.filter((evt) => evt.collegeId === collegeId);
    },

    async getRawById(id: EntityId, collegeId: EntityId): Promise<CampusEvent | null> {
      return (
        events.find((evt) => evt.id === id && evt.collegeId === collegeId) ?? null
      );
    },
  };
}
