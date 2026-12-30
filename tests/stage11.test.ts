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
  buildStudyPlanPrompt,
  detectScheduleConflicts,
  formatScheduleByDay,
  generateStudyPlan,
  isValidIsoDate,
  parseTimeToMinutes,
  validateGeneratedSchedule,
  validateStudyPlanInput,
} from '@/server/studyPlanner';
import { DEMO_USER_ID, resetRepositories } from '@/src/repositories';
import { studyPlanService } from '@/src/services';
import type { StudyPlanSession } from '@/src/types';
import {
  findClientScheduleConflicts,
  getSessionDurationMinutes,
  groupStudySessionsByDay,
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

const VALID_INPUT = {
  title: 'Midterm Revision Plan',
  subjects: ['Data Structures', 'DBMS'],
  examDates: [{ subject: 'Data Structures', date: '2027-03-15' }],
  availability: [
    { dayOfWeek: 'Monday', startTime: '18:00', endTime: '20:30' },
    { dayOfWeek: 'Tuesday', startTime: '18:00', endTime: '20:00' },
  ],
  goals: ['Solve two practice sets per subject'],
  sessionMinutes: 50,
  breakMinutes: 10,
};

const VALID_AI_SCHEDULE = {
  title: 'Midterm Revision Plan',
  goals: ['Solve two practice sets per subject'],
  schedule: [
    {
      day: 'Tuesday',
      startTime: '18:00',
      endTime: '18:50',
      subject: 'DBMS',
      task: 'Revise normalization forms',
      isBreak: false,
    },
    {
      day: 'Monday',
      startTime: '18:50',
      endTime: '19:00',
      subject: 'Break',
      task: 'Short rest and hydration break',
      isBreak: true,
    },
    {
      day: 'Monday',
      startTime: '18:00',
      endTime: '18:50',
      subject: 'Data Structures',
      task: 'Practice trees and traversals',
      isBreak: false,
    },
    {
      day: 'Monday',
      startTime: '19:00',
      endTime: '19:50',
      subject: 'DBMS',
      task: 'Review SQL joins and indexing',
      isBreak: false,
    },
  ],
};

beforeEach(() => {
  resetRepositories();
});

afterEach(() => {
  resetRepositories();
});

describe('Stage 11 — AI Study Planner', () => {
  it('validates planner inputs, times, ISO calendar dates, and defaults', () => {
    assert.equal(parseTimeToMinutes('09:30'), 570);
    assert.equal(parseTimeToMinutes('25:00'), null);
    assert.equal(isValidIsoDate('2027-03-15'), true);
    assert.equal(isValidIsoDate('2027-02-31'), false);

    // Non-object body
    assert.throws(
      () => validateStudyPlanInput(null),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );

    // Missing subjects
    assert.throws(
      () => validateStudyPlanInput({ ...VALID_INPUT, subjects: [] }),
      (err: unknown) => err instanceof AiOrchestrationError && err.code === 'INVALID_REQUEST',
    );

    // Invalid availability end <= start
    assert.throws(
      () =>
        validateStudyPlanInput({
          ...VALID_INPUT,
          availability: [{ dayOfWeek: 'Monday', startTime: '19:00', endTime: '18:00' }],
        }),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );

    // Invalid exam calendar date
    assert.throws(
      () =>
        validateStudyPlanInput({
          ...VALID_INPUT,
          examDates: [{ subject: 'DBMS', date: '2027-02-31' }],
        }),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );

    // Out-of-range session/break lengths
    assert.throws(
      () => validateStudyPlanInput({ ...VALID_INPUT, sessionMinutes: 10 }),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );
    assert.throws(
      () => validateStudyPlanInput({ ...VALID_INPUT, breakMinutes: 90 }),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );

    // Valid defaults & deduplication
    const normalized = validateStudyPlanInput({
      subjects: ['Data Structures', 'Data Structures', 'DBMS'],
      availability: [{ dayOfWeek: 'Monday', startTime: '18:00', endTime: '20:00' }],
    });
    assert.deepEqual(normalized.subjects, ['Data Structures', 'DBMS']);
    assert.equal(normalized.sessionMinutes, 60);
    assert.equal(normalized.breakMinutes, 15);
    assert.equal(normalized.title, 'Data Structures & DBMS Study Plan');
  });

  it('builds grounded JSON-only prompts using shared CampusGenie system instructions', () => {
    const normalized = validateStudyPlanInput(VALID_INPUT);
    const prompt = buildStudyPlanPrompt(normalized);
    assert.match(prompt.systemInstruction, /CampusGenie/i);
    assert.match(prompt.systemInstruction, /Respond ONLY with valid raw JSON/i);
    assert.match(prompt.systemInstruction, /Do NOT invent official college exam dates/i);
    assert.match(prompt.input, /<student_study_plan_input>/);
    assert.match(prompt.input, /Data Structures/);
  });

  it('generates and formats schedules from valid and markdown-fenced AI JSON responses', async () => {
    const fencedAdapter: GeminiClientAdapter = {
      async generateText(params) {
        assert.equal(params.model, DEFAULT_GEMINI_MODEL);
        return {
          text: `\`\`\`json\n${JSON.stringify(VALID_AI_SCHEDULE)}\n\`\`\``,
          model: params.model,
        };
      },
    };

    const draft = await generateStudyPlan(VALID_INPUT, {
      adapter: fencedAdapter,
      config: TEST_CONFIG,
    });

    assert.equal(draft.title, 'Midterm Revision Plan');
    assert.equal(draft.schedule.length, 4);
    assert.equal(draft.warnings.length, 0);

    // Chronologically sorted (Monday before Tuesday, 18:00 before 18:50)
    assert.equal(draft.schedule[0].day, 'Monday');
    assert.equal(draft.schedule[0].startTime, '18:00');
    assert.equal(draft.schedule[3].day, 'Tuesday');
    assert.ok(draft.schedule.every((s) => /^sess-\d+$/.test(s.id)));

    // Day formatting totals
    assert.equal(draft.formattedByDay.length, 2);
    assert.equal(draft.formattedByDay[0].totalStudyMinutes, 100);
    assert.equal(draft.formattedByDay[0].totalBreakMinutes, 10);
    assert.equal(draft.formattedByDay[1].totalStudyMinutes, 50);

    // Missing break warning when 2+ study sessions have no break
    const noBreakCheck = validateGeneratedSchedule([
      {
        day: 'Monday',
        startTime: '18:00',
        endTime: '18:50',
        subject: 'DBMS',
        task: 'Normalization',
        isBreak: false,
      },
      {
        day: 'Monday',
        startTime: '19:00',
        endTime: '19:50',
        subject: 'OS',
        task: 'Processes',
        isBreak: false,
      },
    ]);
    assert.equal(noBreakCheck.warnings.length, 1);
    assert.match(noBreakCheck.warnings[0], /break/i);
  });

  it('rejects empty, malformed, invalid-range, and missing-field AI responses with HTTP 502', async () => {
    const badOutputs = [
      '',
      'not json at all',
      JSON.stringify([]),
      JSON.stringify({ schedule: [] }),
      JSON.stringify({
        schedule: [
          {
            day: 'Monday',
            startTime: '20:00',
            endTime: '19:00',
            subject: 'DBMS',
            task: 'Invalid range',
            isBreak: false,
          },
        ],
      }),
      JSON.stringify({
        schedule: [
          {
            day: 'Monday',
            startTime: '18:00',
            endTime: '19:00',
            subject: '',
            task: 'Missing subject',
            isBreak: false,
          },
        ],
      }),
    ];

    for (const raw of badOutputs) {
      const adapter: GeminiClientAdapter = {
        async generateText() {
          return { text: raw, model: DEFAULT_GEMINI_MODEL };
        },
      };
      await assert.rejects(
        () => generateStudyPlan(VALID_INPUT, { adapter, config: TEST_CONFIG }),
        (err: unknown) =>
          err instanceof AiOrchestrationError &&
          err.code === 'INVALID_AI_RESPONSE' &&
          err.status === 502,
      );
    }
  });

  it('detects overlapping sessions and invalid ranges on both backend and client utilities', () => {
    const overlapping: StudyPlanSession[] = [
      {
        id: 'a',
        day: 'Monday',
        startTime: '18:00',
        endTime: '19:00',
        subject: 'Data Structures',
        task: 'Graphs',
        isBreak: false,
      },
      {
        id: 'b',
        day: 'Monday',
        startTime: '18:30',
        endTime: '19:30',
        subject: 'DBMS',
        task: 'Transactions',
        isBreak: false,
      },
    ];

    const serverConflicts = detectScheduleConflicts(overlapping);
    assert.equal(serverConflicts.length, 1);
    assert.match(serverConflicts[0].reason, /Overlapping sessions/);

    assert.throws(
      () => validateGeneratedSchedule(overlapping),
      (err: unknown) =>
        err instanceof AiOrchestrationError &&
        err.code === 'INVALID_AI_RESPONSE' &&
        /conflict/i.test(err.message),
    );

    const clientConflicts = findClientScheduleConflicts(overlapping);
    assert.equal(clientConflicts.length, 1);
    assert.match(clientConflicts[0], /Overlap on Monday/);

    // Client duration & grouping helpers
    assert.equal(getSessionDurationMinutes(overlapping[0]), 60);
    const invalidRange: StudyPlanSession = {
      id: 'c',
      day: 'Tuesday',
      startTime: '19:00',
      endTime: '18:00',
      subject: 'OS',
      task: 'Scheduling',
      isBreak: false,
    };
    assert.equal(getSessionDurationMinutes(invalidRange), 0);
    assert.equal(findClientScheduleConflicts([invalidRange]).length, 1);

    const formatted = formatScheduleByDay([overlapping[0]]);
    const clientGrouped = groupStudySessionsByDay([overlapping[0]]);
    assert.equal(formatted[0].totalStudyMinutes, 60);
    assert.equal(clientGrouped[0].totalMinutes, 60);
  });

  it('persists, updates, isolates by student, and deletes plans via mock repository service', async () => {
    const initial = await studyPlanService.listPlans(DEMO_USER_ID);
    const saved = await studyPlanService.savePlan({
      userId: DEMO_USER_ID,
      title: 'Saved Stage 11 Plan',
      subjects: VALID_INPUT.subjects,
      examDates: VALID_INPUT.examDates,
      availability: VALID_INPUT.availability,
      goals: VALID_INPUT.goals,
      schedule: [
        {
          id: 'sess-1',
          day: 'Monday',
          startTime: '18:00',
          endTime: '18:50',
          subject: 'Data Structures',
          task: 'Review arrays',
          isBreak: false,
        },
      ],
      status: 'active',
    });

    const afterSave = await studyPlanService.listPlans(DEMO_USER_ID);
    assert.equal(afterSave.length, initial.length + 1);

    // Ownership isolation
    const otherUserPlans = await studyPlanService.listPlans('other-student');
    assert.equal(otherUserPlans.some((p) => p.id === saved.id), false);
    const unauthorizedDelete = await studyPlanService.deletePlan(saved.id, 'other-student');
    assert.equal(unauthorizedDelete, false);

    // Update
    const updated = await studyPlanService.updatePlan(
      saved.id,
      { title: 'Updated Stage 11 Plan' },
      DEMO_USER_ID,
    );
    assert.equal(updated?.title, 'Updated Stage 11 Plan');

    // Delete
    const deleted = await studyPlanService.deletePlan(saved.id, DEMO_USER_ID);
    assert.equal(deleted, true);
    const afterDelete = await studyPlanService.listPlans(DEMO_USER_ID);
    assert.equal(afterDelete.length, initial.length);
  });

  it('serves POST /api/study-plans/generate with 200, 400, 502, and 429 rate limiting', async () => {
    let returnBadJson = false;
    const server = await startTestServer({
      adapter: {
        async generateText() {
          return {
            text: returnBadJson ? '{broken' : JSON.stringify(VALID_AI_SCHEDULE),
            model: DEFAULT_GEMINI_MODEL,
          };
        },
      },
      config: { ...TEST_CONFIG, aiRateLimitMax: 3 },
    });

    try {
      // 200 OK
      const okRes = await fetch(`${server.baseUrl}/api/study-plans/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(VALID_INPUT),
      });
      assert.equal(okRes.status, 200);
      const okBody = (await okRes.json()) as {
        title: string;
        schedule: StudyPlanSession[];
      };
      assert.equal(okBody.title, 'Midterm Revision Plan');
      assert.equal(okBody.schedule.length, 4);

      // 400 Bad Request
      const badRes = await fetch(`${server.baseUrl}/api/study-plans/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...VALID_INPUT, subjects: [] }),
      });
      assert.equal(badRes.status, 400);

      // 502 Invalid AI response
      returnBadJson = true;
      const aiFailRes = await fetch(`${server.baseUrl}/api/study-plans/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(VALID_INPUT),
      });
      assert.equal(aiFailRes.status, 502);

      // 429 Rate limited (4th request with max 3)
      const rateRes = await fetch(`${server.baseUrl}/api/study-plans/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(VALID_INPUT),
      });
      assert.equal(rateRes.status, 429);
    } finally {
      await server.close();
    }
  });

  it('enforces Stage 11 scope boundaries (no live DB, payments, or external calendars)', () => {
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
    scanFiles(path.join(root, 'server/studyPlanner'), [
      /from ['"]mongodb['"]/,
      /mongoose/,
      /@pinecone-database\/pinecone/,
      /new GoogleGenAI/,
    ]);
    scanFiles(path.join(root, 'server/routes/studyPlans.ts'), [
      /from ['"]mongodb['"]/,
      /mongoose/,
      /@pinecone-database\/pinecone/,
      /new GoogleGenAI/,
    ]);
    scanFiles(path.join(root, 'src/components/studyPlanner'), [
      /stripe|paypal|razorpay|checkout/i,
      /googleapis|outlook|icloud|webcal/i,
      /@google\/genai/,
      /from ['"]mongodb['"]/,
    ]);
    scanFiles(path.join(root, 'src/pages/StudyPlannerPage.tsx'), [
      /stripe|paypal|razorpay|checkout/i,
      /googleapis|outlook|icloud|webcal/i,
      /@google\/genai/,
      /from ['"]mongodb['"]/,
    ]);
  });
});
