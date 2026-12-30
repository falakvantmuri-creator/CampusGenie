import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { AiOrchestrationError, type GeminiClientAdapter } from '@/server/ai';
import { createApiApp } from '@/server/app';
import { DEFAULT_GEMINI_MODEL, type ServerEnvConfig } from '@/server/config/env';
import {
  askEventsAssistant,
  createMockEventCatalogAdapter,
  filterActiveCollegeEvents,
  getCollegeEventById,
  listCollegeEvents,
  validateCampusEvent,
  validateEventFilter,
  type EventCatalogAdapter,
} from '@/server/events';
import {
  DEMO_COLLEGE_ID,
  DEMO_USER_ID,
  OTHER_COLLEGE_ID,
  resetRepositories,
} from '@/src/repositories';
import { eventService } from '@/src/services';
import type { CampusEvent } from '@/src/types';
import {
  formatEventCategory,
  formatEventDate,
  formatEventTimeRange,
  formatEventVenue,
  isDisplayableEvent,
  sanitizeExternalEventUrl,
  validateEventDateRange,
} from '@/src/utils';

const TEST_CONFIG: ServerEnvConfig = {
  nodeEnv: 'test',
  port: 3000,
  hasGeminiKey: true,
  geminiModel: DEFAULT_GEMINI_MODEL,
  geminiTimeoutMs: 500,
  aiMaxInputLength: 4000,
  aiMaxContextMessages: 6,
  aiMaxContextChars: 6000,
  aiMaxOutputChars: 16000,
  aiMaxRetries: 0,
  aiRateLimitMax: 2,
  aiRateLimitWindowMs: 60000,
  ragTopK: 4,
  ragMinScore: 0.15,
  ragMaxContextChars: 4000,
  mongoUriConfigured: false,
  pineconeKeyConfigured: false,
};

function startTestServer(options?: {
  adapter?: GeminiClientAdapter;
  eventAdapter?: EventCatalogAdapter;
  config?: ServerEnvConfig;
}): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = createApiApp(options);
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo;
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise<void>((res, rej) => {
            server.close((err) => (err ? rej(err) : res()));
          }),
      });
    });
  });
}

beforeEach(() => {
  resetRepositories();
});

afterEach(() => {
  resetRepositories();
});

describe('Stage 12 — College Events Assistant', () => {
  it('validates event records, quarantines invalid data, and enforces tenant isolation', () => {
    assert.equal(validateCampusEvent(null), null);
    assert.equal(validateCampusEvent({ id: 'bad-1' }), null);

    // Invalid endAt <= startAt
    assert.equal(
      validateCampusEvent({
        id: 'bad-time',
        collegeId: DEMO_COLLEGE_ID,
        title: 'Bad Timing Event',
        category: 'Academic',
        description: 'End before start',
        startAt: '2027-01-10T15:00:00.000Z',
        endAt: '2027-01-10T14:00:00.000Z',
        status: 'published',
      }),
      null,
    );

    // Drops unsafe non-https URLs while keeping valid event
    const safeEvent = validateCampusEvent({
      id: 'evt-unsafe-url',
      collegeId: DEMO_COLLEGE_ID,
      title: 'Safe Link Check',
      category: 'Academic',
      description: 'Tests URL sanitizer',
      startAt: '2027-01-10T15:00:00.000Z',
      status: 'published',
      registrationUrl: 'javascript:alert(1)',
    });
    assert.ok(safeEvent);
    assert.equal(safeEvent.registrationUrl, undefined);

    const mixedRaw: unknown[] = [
      { id: 'corrupt' },
      {
        id: 'draft-1',
        collegeId: DEMO_COLLEGE_ID,
        title: 'Draft Event',
        category: 'Academic',
        description: 'Not published yet',
        startAt: '2027-01-10T15:00:00.000Z',
        status: 'draft',
      },
      {
        id: 'cancelled-1',
        collegeId: DEMO_COLLEGE_ID,
        title: 'Cancelled Event',
        category: 'Academic',
        description: 'Cancelled',
        startAt: '2027-01-10T15:00:00.000Z',
        status: 'cancelled',
      },
      {
        id: 'other-tenant',
        collegeId: OTHER_COLLEGE_ID,
        title: 'Other College Event',
        category: 'Academic',
        description: 'Must not leak',
        startAt: '2027-01-10T15:00:00.000Z',
        status: 'published',
      },
      {
        id: 'valid-1',
        collegeId: DEMO_COLLEGE_ID,
        title: 'Verified Workshop',
        category: 'Academic',
        description: 'Open to Northridge students',
        startAt: '2027-01-10T15:00:00.000Z',
        status: 'published',
      },
    ];

    const filtered = filterActiveCollegeEvents(
      mixedRaw,
      { collegeId: DEMO_COLLEGE_ID },
      'Northridge Institute of Technology',
    );
    assert.equal(filtered.invalidSkippedCount, 1);
    assert.equal(filtered.results.length, 1);
    assert.equal(filtered.results[0].event.id, 'valid-1');
    assert.match(filtered.results[0].source.sourceLabel, /Northridge/);
    assert.match(filtered.results[0].source.sourceLabel, /valid-1/);
  });

  it('validates event filters and returns college-scoped listings and details', async () => {
    assert.throws(
      () => validateEventFilter(DEMO_COLLEGE_ID, { fromDate: '2027-02-31' }),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );
    assert.throws(
      () =>
        validateEventFilter(DEMO_COLLEGE_ID, {
          fromDate: '2027-01-20',
          toDate: '2027-01-10',
        }),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );

    const allEvents = await listCollegeEvents({});
    assert.equal(allEvents.collegeId, DEMO_COLLEGE_ID);
    assert.equal(allEvents.events.length, 3);
    assert.equal(
      allEvents.events.some((item) => item.event.collegeId === OTHER_COLLEGE_ID),
      false,
    );

    const careerOnly = await listCollegeEvents({ category: 'Career' });
    assert.equal(careerOnly.events.length, 1);
    assert.equal(careerOnly.events[0].event.id, 'evt-1');

    // Date-only inclusive bound matches 2026-12-31T15:00:00.000Z
    const dec31 = await listCollegeEvents({
      fromDate: '2026-12-31',
      toDate: '2026-12-31',
    });
    assert.equal(dec31.events.length, 1);
    assert.equal(dec31.events[0].event.id, 'evt-1');

    // Details retrieval enforces tenant isolation
    const detailOk = await getCollegeEventById('evt-2');
    assert.equal(detailOk?.event.title, 'Annual Tech Symposium');
    const detailOtherTenant = await getCollegeEventById('evt-other-1');
    assert.equal(detailOtherTenant, null);
  });

  it('handles empty event catalogs and unassigned colleges safely without calling Gemini', async () => {
    let geminiCalled = false;
    const spyAdapter: GeminiClientAdapter = {
      async generateText() {
        geminiCalled = true;
        return { text: 'Should not run', model: DEFAULT_GEMINI_MODEL };
      },
    };

    const unassignedAdapter = createMockEventCatalogAdapter({
      memberships: [],
    });
    const unassignedRes = await askEventsAssistant(
      { question: 'What events are happening?' },
      { eventAdapter: unassignedAdapter, geminiAdapter: spyAdapter, config: TEST_CONFIG },
    );
    assert.equal(unassignedRes.found, false);
    assert.equal(geminiCalled, false);
    assert.match(unassignedRes.answerText, /unavailable/i);

    const emptyAdapter = createMockEventCatalogAdapter({ events: [] });
    const emptyRes = await askEventsAssistant(
      { question: 'Are there any cultural events?' },
      { eventAdapter: emptyAdapter, geminiAdapter: spyAdapter, config: TEST_CONFIG },
    );
    assert.equal(emptyRes.found, false);
    assert.equal(geminiCalled, false);
    assert.equal(emptyRes.sources.length, 0);
    assert.match(emptyRes.answerText, /No matching verified college events/i);
  });

  it('answers event questions strictly from retrieved records and preserves source attribution', async () => {
    let capturedInput = '';
    const mockGemini: GeminiClientAdapter = {
      async generateText(params) {
        capturedInput = params.input;
        assert.match(params.systemInstruction, /NEVER invent events/i);
        return {
          text: 'The Winter Internship Info Session is on Dec 31 at Commons Suite 305.',
          model: params.model,
        };
      },
    };

    const response = await askEventsAssistant(
      { question: 'Tell me about career events', category: 'Career' },
      { geminiAdapter: mockGemini, config: TEST_CONFIG },
    );
    assert.equal(response.found, true);
    assert.match(capturedInput, /Winter Internship Info Session/);
    assert.doesNotMatch(capturedInput, /Southfield Orientation Day/);
    assert.equal(response.sources.length, 1);
    assert.equal(response.sources[0].eventId, 'evt-1');
    assert.match(response.answerText, /Winter Internship Info Session/);

    // Missing/empty question validation
    await assert.rejects(
      () => askEventsAssistant({ question: '   ' }, { geminiAdapter: mockGemini, config: TEST_CONFIG }),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );
  });

  it('formats missing optional fields explicitly and validates client helpers', () => {
    assert.equal(formatEventDate(undefined), 'Date not specified');
    assert.equal(formatEventDate('not-a-date'), 'Date not specified');
    assert.match(formatEventTimeRange('2027-01-12T17:30:00.000Z', undefined), /end time not specified/i);
    assert.equal(formatEventTimeRange(undefined, undefined), 'Time not specified');
    assert.equal(formatEventVenue(''), 'Venue not specified');
    assert.equal(formatEventVenue('Main Hall'), 'Main Hall');
    assert.equal(formatEventCategory(''), 'Uncategorized');
    assert.equal(sanitizeExternalEventUrl('http://insecure.example.com'), null);
    assert.equal(sanitizeExternalEventUrl('https://campus.edu/info'), 'https://campus.edu/info');
    assert.equal(validateEventDateRange('2027-02-10', '2027-02-01'), 'Start date cannot be after end date.');
    assert.equal(validateEventDateRange('2027-02-01', '2027-02-10'), null);
    assert.equal(isDisplayableEvent({ id: 'x', status: 'draft' }), false);
  });

  it('supports client-side search with inclusive date bounds, event details, and saved bookmarks', async () => {
    const found = await eventService.searchEvents(
      { fromDate: '2026-12-31', toDate: '2026-12-31' },
      DEMO_USER_ID,
    );
    assert.equal(found.length, 1);
    assert.equal(found[0].id, 'evt-1');

    const detail = await eventService.getEventById('evt-3', DEMO_USER_ID);
    assert.equal(detail?.title, 'Cultural Night Rehearsals');
    assert.equal(await eventService.getEventById('evt-other-1', DEMO_USER_ID), null);

    // Save & unsave round-trip
    const saved = await eventService.toggleSavedEvent('evt-2', false, DEMO_USER_ID);
    assert.equal(saved, true);
    const listAfterSave = await eventService.listSavedEvents(DEMO_USER_ID);
    assert.equal(listAfterSave.some((entry) => entry.eventId === 'evt-2'), true);

    const unsaved = await eventService.toggleSavedEvent('evt-2', true, DEMO_USER_ID);
    assert.equal(unsaved, false);
  });

  it('serves GET /api/events, GET /api/events/:id, and POST /api/events/ask with error handling and rate limiting', async () => {
    const server = await startTestServer({
      adapter: {
        async generateText() {
          return {
            text: 'Annual Tech Symposium is scheduled at Main Auditorium.',
            model: DEFAULT_GEMINI_MODEL,
          };
        },
      },
      config: { ...TEST_CONFIG, aiRateLimitMax: 2 },
    });

    try {
      const listRes = await fetch(`${server.baseUrl}/api/events?category=Academic`);
      assert.equal(listRes.status, 200);
      const listBody = (await listRes.json()) as {
        events: Array<{ event: CampusEvent }>;
      };
      assert.equal(listBody.events.length, 1);
      assert.equal(listBody.events[0].event.id, 'evt-2');

      const badDateRes = await fetch(`${server.baseUrl}/api/events?fromDate=invalid-date`);
      assert.equal(badDateRes.status, 400);

      const detailOk = await fetch(`${server.baseUrl}/api/events/evt-2`);
      assert.equal(detailOk.status, 200);

      const detail404 = await fetch(`${server.baseUrl}/api/events/evt-other-1`);
      assert.equal(detail404.status, 404);

      const ask1 = await fetch(`${server.baseUrl}/api/events/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Where is the tech symposium?', category: 'Academic' }),
      });
      assert.equal(ask1.status, 200);

      const ask2 = await fetch(`${server.baseUrl}/api/events/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '   ' }),
      });
      assert.equal(ask2.status, 400);

      const ask3 = await fetch(`${server.baseUrl}/api/events/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'Another question' }),
      });
      assert.equal(ask3.status, 429);
    } finally {
      await server.close();
    }
  });

  it('enforces Stage 12 scope boundaries (no live DB, RSVP forms, payments, or duplicate Gemini clients)', () => {
    const scanFiles = (target: string, patterns: RegExp[]) => {
      const stat = fs.statSync(target);
      const files = stat.isDirectory()
        ? fs
            .readdirSync(target)
            .filter((name) => /\.(ts|tsx)$/.test(name))
            .map((name) => path.join(target, name))
        : [target];

      for (const file of files) {
        const content = fs.readFileSync(file, 'utf8');
        for (const pattern of patterns) {
          assert.equal(
            pattern.test(content),
            false,
            `Forbidden pattern ${pattern} found in ${file}`,
          );
        }
      }
    };

    const root = process.cwd();
    scanFiles(path.join(root, 'server/events'), [
      /from ['"]mongodb['"]/,
      /mongoose/,
      /@pinecone-database\/pinecone/,
      /new GoogleGenAI/,
    ]);
    scanFiles(path.join(root, 'server/routes/events.ts'), [
      /from ['"]mongodb['"]/,
      /mongoose/,
      /@pinecone-database\/pinecone/,
      /new GoogleGenAI/,
    ]);
    scanFiles(path.join(root, 'src/components/events'), [
      /\bRSVP\b/i,
      /stripe|paypal|razorpay|checkout/i,
      /@google\/genai/,
      /from ['"]mongodb['"]/,
    ]);
    scanFiles(path.join(root, 'src/pages/EventsPage.tsx'), [
      /\bRSVP\b/i,
      /stripe|paypal|razorpay|checkout/i,
      /@google\/genai/,
      /from ['"]mongodb['"]/,
    ]);
  });
});
