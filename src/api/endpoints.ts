export const API_ENDPOINTS = {
  health: '/health',
  // Stage 1 baseline endpoints (preserved)
  resources: '/resources',
  resourceById: (id: string) => `/resources/${encodeURIComponent(id)}`,
  schedule: '/schedule',
  assistantMessages: '/assistant/messages',
  assistantAsk: '/assistant/ask',
  // Documented CampusGenie API groups (TECHNICAL_SPECIFICATIONS.md §12)
  authRegister: '/auth/register',
  authLogin: '/auth/login',
  authGoogle: '/auth/google',
  authLogout: '/auth/logout',
  authRecover: '/auth/recover',
  profile: '/profile',
  profilePreferences: '/profile/preferences',
  profileDeleteRequest: '/profile/delete-request',
  conversations: '/conversations',
  conversationById: (id: string) => `/conversations/${encodeURIComponent(id)}`,
  conversationMessages: (id: string) =>
    `/conversations/${encodeURIComponent(id)}/messages`,
  studyPlans: '/study-plans',
  studyPlansGenerate: '/study-plans/generate',
  studyPlanById: (id: string) => `/study-plans/${encodeURIComponent(id)}`,
  events: '/events',
  eventsAsk: '/events/ask',
  eventById: (id: string) => `/events/${encodeURIComponent(id)}`,
  savedEvents: '/saved-events',
  savedEventById: (eventId: string) =>
    `/saved-events/${encodeURIComponent(eventId)}`,
  documents: '/documents',
  noticesScan: '/notices/scan',
  feedback: '/feedback',
} as const;
