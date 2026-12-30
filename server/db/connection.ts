import { MongoClient, type Db, type MongoClientOptions } from 'mongodb';
import { AiOrchestrationError } from '../ai/errors';
import { getMongoUri, type ServerEnvConfig } from '../config/env';
import type { DatabaseHealthStatus } from './types';

export interface MongoConnectionOptions {
  uri?: string;
  dbName?: string;
  clientFactory?: (uri: string, options: MongoClientOptions) => MongoClient;
}

export function validateMongoConnectionUri(rawUri: string): string {
  const trimmed = rawUri.trim();
  if (!trimmed) {
    throw new AiOrchestrationError(
      'SERVICE_UNAVAILABLE',
      'MongoDB Atlas connection string is not configured.',
      { status: 503 },
    );
  }
  if (!/^mongodb(\+srv)?:\/\//i.test(trimmed)) {
    throw new AiOrchestrationError(
      'INVALID_REQUEST',
      'Invalid MongoDB connection string format. Expected mongodb:// or mongodb+srv://.',
      { status: 500 },
    );
  }
  return trimmed;
}

/**
 * Strips credentials or SRV connection strings from error messages before logging/returning.
 */
export function sanitizeDatabaseErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Database operation failed.';
  return raw
    .replace(/mongodb(\+srv)?:\/\/[^\s@]+@/gi, 'mongodb$1://[redacted]@')
    .slice(0, 240);
}

export class MongoConnectionManager {
  private readonly uri: string | undefined;
  private readonly dbName: string;
  private readonly clientFactory: (
    uri: string,
    options: MongoClientOptions,
  ) => MongoClient;
  private client: MongoClient | null = null;
  private db: Db | null = null;
  private connectPromise: Promise<Db> | null = null;

  constructor(options: MongoConnectionOptions = {}) {
    this.uri = options.uri ?? getMongoUri();
    this.dbName = options.dbName ?? 'campusgenie';
    this.clientFactory =
      options.clientFactory ??
      ((uri, clientOpts) => new MongoClient(uri, clientOpts));
  }

  isConfigured(): boolean {
    return Boolean(this.uri?.trim());
  }

  isConnected(): boolean {
    return Boolean(this.client && this.db);
  }

  getDbName(): string {
    return this.dbName;
  }

  async connect(): Promise<Db> {
    if (this.db) {
      return this.db;
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    const validatedUri = validateMongoConnectionUri(this.uri ?? '');

    this.connectPromise = (async () => {
      const client = this.clientFactory(validatedUri, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
        maxPoolSize: 10,
        minPoolSize: 0,
      });

      try {
        await client.connect();
        const db = client.db(this.dbName);
        await db.command({ ping: 1 });
        this.client = client;
        this.db = db;
        return db;
      } catch (err: unknown) {
        await client.close().catch(() => undefined);
        throw new AiOrchestrationError(
          'SERVICE_UNAVAILABLE',
          `Unable to connect to MongoDB Atlas: ${sanitizeDatabaseErrorMessage(err)}`,
          { status: 503, retryable: true },
        );
      } finally {
        this.connectPromise = null;
      }
    })();

    return this.connectPromise;
  }

  getDb(): Db {
    if (!this.db) {
      throw new AiOrchestrationError(
        'SERVICE_UNAVAILABLE',
        'MongoDB Atlas connection has not been established.',
        { status: 503, retryable: true },
      );
    }
    return this.db;
  }

  async pingHealth(): Promise<DatabaseHealthStatus> {
    if (!this.isConfigured()) {
      return {
        configured: false,
        connected: false,
        dbName: this.dbName,
      };
    }
    if (!this.db) {
      return {
        configured: true,
        connected: false,
        dbName: this.dbName,
        error: 'Database client is not connected.',
      };
    }

    const start = Date.now();
    try {
      await this.db.command({ ping: 1 });
      return {
        configured: true,
        connected: true,
        dbName: this.dbName,
        latencyMs: Date.now() - start,
      };
    } catch (err: unknown) {
      return {
        configured: true,
        connected: false,
        dbName: this.dbName,
        error: sanitizeDatabaseErrorMessage(err),
      };
    }
  }

  async disconnect(): Promise<void> {
    const activeClient = this.client;
    this.client = null;
    this.db = null;
    this.connectPromise = null;
    if (activeClient) {
      await activeClient.close().catch(() => undefined);
    }
  }
}

export function createMongoConnectionManager(
  config?: Pick<ServerEnvConfig, 'mongoDbName'>,
): MongoConnectionManager {
  return new MongoConnectionManager({
    uri: getMongoUri(),
    dbName: config?.mongoDbName ?? 'campusgenie',
  });
}

export function registerDatabaseShutdownHooks(
  manager: MongoConnectionManager,
): () => void {
  const onSignal = () => {
    void manager.disconnect().finally(() => {
      process.exit(0);
    });
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  return () => {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  };
}
