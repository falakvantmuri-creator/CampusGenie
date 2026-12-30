import crypto from 'node:crypto';
import type { Db } from 'mongodb';
import type {
  EntityId,
  ExamDateEntry,
  StudyAvailabilityBlock,
  StudyPlan,
  StudyPlanSession,
  StudyPlanStatus,
} from '@/src/types';
import { COLLECTIONS, type StudyPlanStore } from '../types';
import { assertSafeEntityId, isSafeEntityId } from './shared';

interface StudyPlanDoc {
  _id: string;
  userId: string;
  title: string;
  subjects: string[];
  examDates: ExamDateEntry[];
  availability: StudyAvailabilityBlock[];
  goals: string[];
  schedule: StudyPlanSession[];
  status: StudyPlanStatus;
  createdAt: string;
  updatedAt: string;
}

function toStudyPlan(doc: StudyPlanDoc): StudyPlan {
  return {
    id: doc._id,
    userId: doc.userId,
    title: doc.title,
    subjects: doc.subjects,
    examDates: doc.examDates,
    availability: doc.availability,
    goals: doc.goals,
    schedule: doc.schedule,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export function createMongoStudyPlanRepository(db: Db): StudyPlanStore {
  const col = db.collection<StudyPlanDoc>(COLLECTIONS.studyPlans);

  return {
    async listByUserId(userId: EntityId): Promise<StudyPlan[]> {
      if (!isSafeEntityId(userId)) return [];
      const docs = await col
        .find({ userId: userId.trim() })
        .sort({ updatedAt: -1 })
        .toArray();
      return docs.map(toStudyPlan);
    },

    async getById(id: EntityId, userId: EntityId): Promise<StudyPlan | null> {
      if (!isSafeEntityId(id) || !isSafeEntityId(userId)) return null;
      const doc = await col.findOne({ _id: id.trim(), userId: userId.trim() });
      return doc ? toStudyPlan(doc) : null;
    },

    async create(plan): Promise<StudyPlan> {
      const safeUserId = assertSafeEntityId(plan.userId, 'user ID');
      const now = new Date().toISOString();
      const doc: StudyPlanDoc = {
        _id: `plan-${crypto.randomUUID()}`,
        userId: safeUserId,
        title: plan.title.trim(),
        subjects: plan.subjects,
        examDates: plan.examDates,
        availability: plan.availability,
        goals: plan.goals,
        schedule: plan.schedule,
        status: plan.status ?? 'active',
        createdAt: now,
        updatedAt: now,
      };
      await col.insertOne(doc);
      return toStudyPlan(doc);
    },

    async update(id: EntityId, userId: EntityId, patch): Promise<StudyPlan | null> {
      if (!isSafeEntityId(id) || !isSafeEntityId(userId)) return null;
      const updates: Record<string, unknown> = {
        updatedAt: new Date().toISOString(),
      };
      if (patch.title !== undefined) updates.title = patch.title.trim();
      if (patch.goals !== undefined) updates.goals = patch.goals;
      if (patch.schedule !== undefined) updates.schedule = patch.schedule;
      if (patch.status !== undefined) updates.status = patch.status;

      const updated = await col.findOneAndUpdate(
        { _id: id.trim(), userId: userId.trim() },
        { $set: updates },
        { returnDocument: 'after' },
      );
      return updated ? toStudyPlan(updated) : null;
    },

    async remove(id: EntityId, userId: EntityId): Promise<boolean> {
      if (!isSafeEntityId(id) || !isSafeEntityId(userId)) return false;
      const res = await col.deleteOne({ _id: id.trim(), userId: userId.trim() });
      return res.deletedCount > 0;
    },
  };
}
