import { Router } from 'express';
import { readServerEnv, type ServerEnvConfig } from '../config/env';
import type { HealthResponse } from '../contracts/api';
import type { DatabaseHealthStatus } from '../db/types';

export interface PineconeHealthCheckResult {
  configured: boolean;
  connected: boolean;
  indexName: string;
  dimensionsMatched?: boolean;
}

export interface HealthRouterOptions {
  config?: ServerEnvConfig;
  pingDatabase?: () => Promise<DatabaseHealthStatus>;
  pingPinecone?: () => Promise<PineconeHealthCheckResult>;
}

export function createHealthRouter(options: HealthRouterOptions = {}): Router {
  const router = Router();

  router.get('/health', async (_req, res) => {
    const env = options.config ?? readServerEnv();
    let mongodbConnected: boolean | undefined;
    let pineconeConnected: boolean | undefined;

    if (env.mongoUriConfigured && options.pingDatabase) {
      const dbStatus = await options.pingDatabase().catch(() => ({
        configured: true,
        connected: false,
        dbName: env.mongoDbName ?? 'campusgenie',
      }));
      mongodbConnected = dbStatus.connected;
    }

    if (env.pineconeKeyConfigured && options.pingPinecone) {
      const pcStatus = await options.pingPinecone().catch(() => ({
        configured: true,
        connected: false,
        indexName: env.pineconeIndexName ?? 'campusgenie-knowledge',
      }));
      pineconeConnected = pcStatus.connected;
    }

    const payload: HealthResponse = {
      status: 'ok',
      services: {
        geminiConfigured: env.hasGeminiKey,
        mongodbConfigured: env.mongoUriConfigured,
        ...(mongodbConnected !== undefined ? { mongodbConnected } : {}),
        pineconeConfigured: env.pineconeKeyConfigured,
        ...(pineconeConnected !== undefined ? { pineconeConnected } : {}),
      },
      timestamp: new Date().toISOString(),
    };
    res.json(payload);
  });

  return router;
}
