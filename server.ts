import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createApiApp, setViteMiddleware, type CreateAppOptions } from './server/app';
import { DEFAULT_EMBEDDING_DIMENSIONS, readServerEnv } from './server/config/env';
import {
  createMongoConnectionManager,
  createMongoRepositories,
  ensureDatabaseSchema,
  registerDatabaseShutdownHooks,
  seedDatabaseDefaultsIfEmpty,
  sanitizeDatabaseErrorMessage,
} from './server/db';
import {
  createPineconeClientManager,
  sanitizePineconeErrorMessage,
} from './server/pinecone';

async function startServer() {
  const env = readServerEnv();
  const appOptions: CreateAppOptions = { config: env };
  let pineconeManager: ReturnType<typeof createPineconeClientManager> | undefined;
  if (env.pineconeKeyConfigured) {
    try {
      pineconeManager = createPineconeClientManager(env);
      appOptions.pineconeManager = pineconeManager;
      appOptions.pingPinecone = () => pineconeManager!.pingHealth();
    } catch (err: unknown) {
      const safeError = sanitizePineconeErrorMessage(err);
      console.warn(`Pinecone initialization warning: ${safeError}`);
      appOptions.pingPinecone = async () => ({
        configured: true,
        connected: false,
        indexName: sanitizePineconeErrorMessage(env.pineconeIndexName ?? 'missing').slice(0, 80),
        expectedDimensions: env.embeddingDimensions ?? DEFAULT_EMBEDDING_DIMENSIONS,
        error: safeError,
      });
    }
  }
  const app = createApiApp(appOptions);

  // Bind port immediately so platform pre-warming succeeds instantly
  const server = app.listen(env.port, '0.0.0.0', () => {
    console.log(
      `CampusGenie server listening on http://localhost:${env.port} (Gemini: ${env.hasGeminiKey}, MongoDB: ${env.mongoUriConfigured}, Pinecone: ${env.pineconeKeyConfigured})`,
    );
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${env.port} is already in use.`);
    } else {
      console.error('Server listen error:', err);
    }
    process.exit(1);
  });

  // Background initialization of Vite, MongoDB, and Pinecone in parallel
  (async () => {
    const vitePromise = (async () => {
      if (env.nodeEnv !== 'production') {
        try {
          const { createServer: createViteServer } = await import('vite');
          const vite = await createViteServer({
            server: { middlewareMode: true },
            appType: 'spa',
          });
          setViteMiddleware(vite.middlewares);
        } catch (err: unknown) {
          console.error('Vite dev server initialization error:', err);
        }
      }
    })();

    const dbPromise = (async () => {
      if (env.mongoUriConfigured) {
        try {
          const mongoManager = createMongoConnectionManager(env);
          registerDatabaseShutdownHooks(mongoManager);
          const db = await mongoManager.connect();
          await ensureDatabaseSchema(db);
          await seedDatabaseDefaultsIfEmpty(db);
          const repositories = createMongoRepositories(db);
          Object.assign(appOptions, repositories, {
            pingDatabase: () => mongoManager.pingHealth(),
          });
          console.log(
            `MongoDB Atlas connected (database: ${mongoManager.getDbName()})`,
          );
        } catch (err: unknown) {
          console.warn(
            `MongoDB connection warning (${sanitizeDatabaseErrorMessage(err)}); running with in-memory fallback repositories.`,
          );
        }
      } else {
        console.log(
          'MongoDB Atlas URI not configured; running with in-memory fallback repositories.',
        );
      }
    })();

    const pineconePromise = (async () => {
      if (pineconeManager) {
        try {
          const status = await pineconeManager.verifyConnection();
          console.log(
            `Pinecone connected (index: ${status.indexName}, dimension: ${status.actualDimensions ?? status.expectedDimensions})`,
          );
        } catch (err: unknown) {
          console.warn(
            `Pinecone verification warning: ${sanitizePineconeErrorMessage(err)}`,
          );
        }
      } else {
        console.log(
          'Pinecone API key not configured; running RAG retrieval with in-memory fallback adapter.',
        );
      }
    })();

    await Promise.all([vitePromise, dbPromise, pineconePromise]).catch(() => {});
  })().catch(() => {});
}

startServer().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : 'Unknown startup error';
  console.error(`Failed to start CampusGenie server: ${message}`);
  process.exit(1);
});
