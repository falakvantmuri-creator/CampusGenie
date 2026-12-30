import { Router } from 'express';
import type { ServerEnvConfig } from '../config/env';
import {
  appendStudentConversationMessage,
  createMockConversationStores,
  createStudentConversation,
  deleteStudentConversation,
  getStudentConversation,
  listStudentConversationMessages,
  listStudentConversations,
  updateStudentConversation,
  type ConversationStore,
  type MessageStore,
} from '../conversations';
import { requireAuthenticatedStudent } from '../middleware/auth';
import { createRateLimiter } from '../middleware/rateLimit';
import {
  createMockStudentTokenVerifier,
  type StudentTokenVerifier,
} from '../profile';

export interface ConversationsRouterOptions {
  conversationStore?: ConversationStore;
  messageStore?: MessageStore;
  tokenVerifier?: StudentTokenVerifier;
  config: ServerEnvConfig;
  now?: () => number;
}

export function createConversationsRouter(
  options: ConversationsRouterOptions,
): Router {
  const router = Router();
  const mockDefaults =
    !options.conversationStore || !options.messageStore
      ? createMockConversationStores()
      : null;

  const conversationStore =
    options.conversationStore ?? mockDefaults!.conversationStore;
  const messageStore = options.messageStore ?? mockDefaults!.messageStore;
  const tokenVerifier =
    options.tokenVerifier ?? createMockStudentTokenVerifier();

  const limiter = createRateLimiter({
    maxRequests: Math.max(options.config.aiRateLimitMax, 60),
    windowMs: options.config.aiRateLimitWindowMs,
    now: options.now,
  });

  const deps = { conversationStore, messageStore };

  router.get('/conversations', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, tokenVerifier);
      const conversations = await listStudentConversations(
        auth,
        {
          search: req.query.search,
          includeArchived: req.query.includeArchived,
          limit: req.query.limit,
        },
        deps,
      );
      res.status(200).json({ data: conversations });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/conversations', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, tokenVerifier);
      const conversation = await createStudentConversation(auth, req.body, deps);
      res.status(201).json({ data: conversation });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.get('/conversations/:id', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, tokenVerifier);
      const result = await getStudentConversation(auth, req.params.id, deps);
      res.status(200).json({ data: result });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.patch('/conversations/:id', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, tokenVerifier);
      const updated = await updateStudentConversation(
        auth,
        req.params.id,
        req.body,
        deps,
      );
      res.status(200).json({ data: updated });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.delete('/conversations/:id', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, tokenVerifier);
      const result = await deleteStudentConversation(auth, req.params.id, deps);
      res.status(200).json({ data: result });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.get('/conversations/:id/messages', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, tokenVerifier);
      const messages = await listStudentConversationMessages(
        auth,
        req.params.id,
        { limit: req.query.limit },
        deps,
      );
      res.status(200).json({ data: messages });
    } catch (err: unknown) {
      next(err);
    }
  });

  router.post('/conversations/:id/messages', limiter, async (req, res, next) => {
    try {
      const auth = await requireAuthenticatedStudent(req, tokenVerifier);
      const message = await appendStudentConversationMessage(
        auth,
        req.params.id,
        req.body,
        deps,
      );
      res.status(201).json({ data: message });
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
