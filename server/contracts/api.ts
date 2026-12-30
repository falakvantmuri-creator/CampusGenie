/**
 * Shared frontend/backend REST boundary contracts.
 * Mirrors TECHNICAL_SPECIFICATIONS.md §12 API groups.
 */
export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
  };
  timestamp: string;
}

export interface HealthResponse {
  status: 'ok';
  services: {
    geminiConfigured: boolean;
    mongodbConfigured: boolean;
    mongodbConnected?: boolean;
    pineconeConfigured: boolean;
    pineconeConnected?: boolean;
  };
  timestamp: string;
}

export const BACKEND_ROUTE_GROUPS = [
  'auth',
  'profile',
  'conversations',
  'messages',
  'knowledge',
  'documents',
  'study-plans',
  'events',
  'saved-events',
  'notices',
  'feedback',
  'health',
] as const;

export type BackendRouteGroup = (typeof BACKEND_ROUTE_GROUPS)[number];
