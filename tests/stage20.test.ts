import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createApiApp } from '../server/app';
import { issueSignedStudentToken } from '../server/auth/token';
import { readServerEnv, type ServerEnvConfig } from '../server/config/env';
import type { EventCatalogAdapter } from '../server/events/types';
import { appConfig, validateClientEnv } from '../src/config/app.config';

async function startServer(app: ReturnType<typeof createApiApp>) {
  const server = http.createServer(app);
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const addr = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  };
}

function buildTestConfig(overrides: Partial<ServerEnvConfig> = {}): ServerEnvConfig {
  return {
    ...readServerEnv(),
    nodeEnv: 'test',
    hasGeminiKey: true,
    mongoUriConfigured: false,
    pineconeKeyConfigured: false,
    corsAllowedOrigins: ['https://campusgenie.vercel.app'],
    ...overrides,
  };
}

describe('Stage 20 — Final System Verification, Security, Performance & Deployment Readiness', () => {
  it('enforces explicit origin-allowlist CORS policy and hardened security headers', async () => {
    const app = createApiApp({ config: buildTestConfig() });
    const srv = await startServer(app);

    try {
      // Allowed Vercel origin receives explicit CORS header (never wildcard *)
      const allowedPreflight = await fetch(`${srv.baseUrl}/api/health`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://campusgenie.vercel.app' },
      });
      assert.equal(allowedPreflight.status, 204);
      assert.equal(
        allowedPreflight.headers.get('access-control-allow-origin'),
        'https://campusgenie.vercel.app',
      );
      assert.notEqual(
        allowedPreflight.headers.get('access-control-allow-origin'),
        '*',
      );
      assert.equal(
        allowedPreflight.headers.get('x-content-type-options'),
        'nosniff',
      );
      assert.equal(allowedPreflight.headers.get('referrer-policy'), 'no-referrer');

      // Disallowed cross-origin preflight is rejected with 403
      const blockedPreflight = await fetch(`${srv.baseUrl}/api/health`, {
        method: 'OPTIONS',
        headers: { Origin: 'https://untrusted.example.com' },
      });
      assert.equal(blockedPreflight.status, 403);
      assert.equal(
        blockedPreflight.headers.get('access-control-allow-origin'),
        null,
      );
    } finally {
      await srv.close();
    }
  });

  it('scopes authenticated events queries by student college and validates study-plan schedules', async () => {
    const studentColleges = new Map<string, string | null>([
      ['user-a', 'college-a'],
      ['user-b', 'college-b'],
    ]);

    const eventAdapter: EventCatalogAdapter = {
      async resolveCollegeId(userId) {
        return userId ? (studentColleges.get(userId) ?? null) : 'college-a';
      },
      async getCollegeName(collegeId) {
        return collegeId === 'college-a' ? 'Alpha College' : 'Beta College';
      },
      async listRawByCollege(collegeId) {
        return [
          {
            id: `evt-${collegeId}`,
            collegeId,
            title: `${collegeId} Hackathon`,
            category: 'Technical',
            description: 'Verified campus hackathon.',
            startAt: '2026-10-15T09:00:00.000Z',
            venue: 'Main Auditorium',
            status: 'published',
            createdAt: '2026-09-01T00:00:00.000Z',
            updatedAt: '2026-09-01T00:00:00.000Z',
          },
        ];
      },
      async getRawById(id, collegeId) {
        if (id === `evt-${collegeId}`) {
          return {
            id,
            collegeId,
            title: `${collegeId} Hackathon`,
            category: 'Technical',
            description: 'Verified campus hackathon.',
            startAt: '2026-10-15T09:00:00.000Z',
            venue: 'Main Auditorium',
            status: 'published',
            createdAt: '2026-09-01T00:00:00.000Z',
            updatedAt: '2026-09-01T00:00:00.000Z',
          };
        }
        return null;
      },
    };

    const app = createApiApp({
      config: buildTestConfig(),
      eventAdapter,
    });
    const srv = await startServer(app);
    const tokenB = issueSignedStudentToken('user-b').token;

    try {
      // Authenticated student B only sees college-b events (not college-a)
      const eventsRes = await fetch(`${srv.baseUrl}/api/events`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(eventsRes.status, 200);
      const eventsBody = (await eventsRes.json()) as {
        collegeId: string;
        events: Array<{ event: { id: string; collegeId: string } }>;
      };
      assert.equal(eventsBody.collegeId, 'college-b');
      assert.equal(eventsBody.events.length, 1);
      assert.equal(eventsBody.events[0].event.id, 'evt-college-b');

      // Cross-college event detail lookup returns 404
      const foreignEventRes = await fetch(`${srv.baseUrl}/api/events/evt-college-a`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.equal(foreignEventRes.status, 404);

      // Study-plan schedule validation rejects malformed session entries with 400
      const invalidPlanRes = await fetch(`${srv.baseUrl}/api/study-plans`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenB}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Invalid Schedule Plan',
          subjects: ['Algorithms'],
          schedule: [
            {
              day: 'Monday',
              startTime: '18:00',
              endTime: '17:00', // Invalid: end before start
              subject: 'Algorithms',
              task: 'Graphs',
            },
          ],
        }),
      });
      assert.equal(invalidPlanRes.status, 400);
    } finally {
      await srv.close();
    }
  });

  it('verifies API response times remain well within performance targets and accessibility landmarks exist', async () => {
    const app = createApiApp({ config: buildTestConfig() });
    const srv = await startServer(app);
    const token = issueSignedStudentToken('demo-user-1').token;

    try {
      const t0 = performance.now();
      const healthRes = await fetch(`${srv.baseUrl}/api/health`);
      const healthMs = performance.now() - t0;
      assert.equal(healthRes.status, 200);
      assert.ok(healthMs < 500, `Expected /api/health < 500ms, got ${healthMs}ms`);

      const t1 = performance.now();
      const convRes = await fetch(`${srv.baseUrl}/api/conversations`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const convMs = performance.now() - t1;
      assert.equal(convRes.status, 200);
      assert.ok(convMs < 500, `Expected /api/conversations < 500ms, got ${convMs}ms`);
    } finally {
      await srv.close();
    }

    // Verify WCAG accessibility landmarks and focus restoration hooks in layout & modal
    const layoutSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/layouts/AppLayout.tsx'),
      'utf8',
    );
    const modalSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ui/Modal.tsx'),
      'utf8',
    );
    assert.match(layoutSource, /Skip to main content/);
    assert.match(layoutSource, /id="main-content"/);
    assert.match(modalSource, /aria-labelledby/);
    assert.match(modalSource, /previousFocusRef/);
  });

  it('confirms production documentation, clean client environment config, and server-only secrets', () => {
    assert.equal(validateClientEnv().valid, true);
    assert.equal(appConfig.appName, 'CampusGenie');

    const readme = fs.readFileSync(path.resolve(process.cwd(), 'README.md'), 'utf8');
    assert.match(readme, /MONGODB_URI/);
    assert.match(readme, /PINECONE_API_KEY/);
    assert.match(readme, /GEMINI_API_KEY/);
    assert.match(readme, /CORS_ALLOWED_ORIGINS/);
    assert.match(readme, /Vercel/);
    assert.match(readme, /Render/);

    const envExample = fs.readFileSync(
      path.resolve(process.cwd(), '.env.example'),
      'utf8',
    );
    assert.match(envExample, /^GEMINI_API_KEY=/m);
    assert.match(envExample, /^MONGODB_URI=/m);
    assert.match(envExample, /^PINECONE_API_KEY=/m);
    assert.doesNotMatch(envExample, /^AUTH_SESSION_SECRET=/m);
  });
});
