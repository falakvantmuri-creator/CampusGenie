import type { Db } from 'mongodb';
import type { DatabaseRepositoryBundle } from '../types';
import { createMongoConversationRepositories } from './mongoConversationRepository';
import { createMongoDocumentRepository } from './mongoDocumentRepository';
import { createMongoEventRepositories } from './mongoEventRepository';
import { createMongoFeedbackRepository } from './mongoFeedbackRepository';
import { createMongoProfileRepositories } from './mongoProfileRepository';
import { createMongoStudyPlanRepository } from './mongoStudyPlanRepository';
import { createMongoUserRepository } from './mongoUserRepository';

export * from './shared';
export * from './mongoUserRepository';
export * from './mongoProfileRepository';
export * from './mongoConversationRepository';
export * from './mongoStudyPlanRepository';
export * from './mongoEventRepository';
export * from './mongoDocumentRepository';
export * from './mongoFeedbackRepository';

export function createMongoRepositories(db: Db): DatabaseRepositoryBundle {
  const userStore = createMongoUserRepository(db);
  const { profileStore, preferencesStore } = createMongoProfileRepositories(db);
  const { conversationStore, messageStore } =
    createMongoConversationRepositories(db);
  const studyPlanStore = createMongoStudyPlanRepository(db);
  const { eventAdapter, savedEventStore } = createMongoEventRepositories(db);
  const documentStore = createMongoDocumentRepository(db);
  const feedbackStore = createMongoFeedbackRepository(db);

  return {
    userStore,
    profileStore,
    preferencesStore,
    conversationStore,
    messageStore,
    studyPlanStore,
    eventAdapter,
    savedEventStore,
    documentStore,
    feedbackStore,
  };
}
