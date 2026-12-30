import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { AiOrchestrationError } from '@/server/ai';
import { createApiApp } from '@/server/app';
import { DEFAULT_GEMINI_MODEL, type ServerEnvConfig } from '@/server/config/env';
import {
  createMockProfileStores,
  createMockStudentTokenVerifier,
  getAuthenticatedStudentPreferences,
  getAuthenticatedStudentProfile,
  requestStudentAccountDeletion,
  updateAuthenticatedStudentPreferences,
  updateAuthenticatedStudentProfile,
  validatePreferencesUpdatePayload,
  validateProfileImageUrl,
  validateProfileUpdatePayload,
  type StudentPreferencesStore,
  type StudentProfileStore,
  type StudentTokenVerifier,
} from '@/server/profile';
import { DEMO_USER_ID, resetRepositories } from '@/src/repositories';
import { profileService } from '@/src/services';
import {
  getStudentInitials,
  sanitizeAvatarUrl,
  validateProfileForm,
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
  aiRateLimitMax: 5,
  aiRateLimitWindowMs: 60000,
  ragTopK: 4,
  ragMinScore: 0.15,
  ragMaxContextChars: 4000,
  mongoUriConfigured: false,
  pineconeKeyConfigured: false,
};

function startTestServer(options?: {
  profileStore?: StudentProfileStore;
  preferencesStore?: StudentPreferencesStore;
  tokenVerifier?: StudentTokenVerifier;
}): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = createApiApp({
    ...options,
    config: TEST_CONFIG,
  });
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

describe('Stage 14 — Student Profile and Preferences', () => {
  it('validates documented fields strictly and blocks mass assignment of undocumented or privileged properties', () => {
    assert.equal(validateProfileImageUrl(''), undefined);
    assert.equal(
      validateProfileImageUrl('https://cdn.example.com/student.png'),
      'https://cdn.example.com/student.png',
    );
    assert.throws(
      () => validateProfileImageUrl('javascript:alert(1)'),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );
    assert.throws(
      () => validateProfileImageUrl('http://insecure.example.com/avatar.png'),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );

    // Valid documented update
    const validPatch = validateProfileUpdatePayload({
      fullName: '  Riya Kulkarni  ',
      profileImageUrl: 'https://cdn.example.com/riya.jpg',
      preferredLanguage: 'kn',
    });
    assert.equal(validPatch.fullName, 'Riya Kulkarni');
    assert.equal(validPatch.preferredLanguage, 'kn');

    // Empty / invalid name rejected
    assert.throws(
      () => validateProfileUpdatePayload({}),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );
    assert.throws(
      () => validateProfileUpdatePayload({ fullName: 'A' }),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );

    // Unsupported language rejected
    assert.throws(
      () => validatePreferencesUpdatePayload({ preferredLanguage: 'fr' }),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 400,
    );

    // Mass-assignment & undocumented academic/role fields rejected (OWASP API3)
    const forbiddenFields = [
      { role: 'admin' },
      { collegeId: 'college-south-2' },
      { course: 'Computer Science' },
      { department: 'CSE' },
      { semester: 5 },
      { academicYear: '2026' },
      { email: 'attacker@example.com' },
      { accountStatus: 'active' },
    ];
    for (const payload of forbiddenFields) {
      assert.throws(
        () => validateProfileUpdatePayload(payload),
        (err: unknown) =>
          err instanceof AiOrchestrationError && err.status === 400,
        `Expected rejection for payload ${JSON.stringify(payload)}`,
      );
    }
  });

  it('enforces student authorization and strict per-student isolation in profile & preferences services', async () => {
    const stores = createMockProfileStores({
      users: [
        {
          id: 'student-a',
          email: 'a@campus.edu',
          authProvider: 'password',
          accountStatus: 'active',
        },
        {
          id: 'student-b',
          email: 'b@campus.edu',
          authProvider: 'google',
          accountStatus: 'active',
        },
      ],
      profiles: [
        {
          id: 'prof-a',
          userId: 'student-a',
          fullName: 'Student A',
          preferredLanguage: 'en',
          createdAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z',
        },
        {
          id: 'prof-b',
          userId: 'student-b',
          fullName: 'Student B',
          preferredLanguage: 'hi',
          createdAt: '2026-09-01T00:00:00.000Z',
          updatedAt: '2026-09-01T00:00:00.000Z',
        },
      ],
    });

    // Missing authentication rejected (401)
    await assert.rejects(
      () => getAuthenticatedStudentProfile(null, stores),
      (err: unknown) => err instanceof AiOrchestrationError && err.status === 401,
    );

    const ctxA = { userId: 'student-a', role: 'student' as const };
    const ctxB = { userId: 'student-b', role: 'student' as const };

    const updatedA = await updateAuthenticatedStudentProfile(
      ctxA,
      { fullName: 'Student A Updated', preferredLanguage: 'kn' },
      stores,
    );
    assert.equal(updatedA.fullName, 'Student A Updated');
    assert.equal(updatedA.preferredLanguage, 'kn');
    assert.equal(updatedA.role, 'student');
    assert.equal('googleSubject' in updatedA, false);

    // Student B remains isolated
    const prefB = await getAuthenticatedStudentPreferences(ctxB, stores);
    assert.equal(prefB.preferredLanguage, 'hi');

    await updateAuthenticatedStudentPreferences(
      ctxB,
      { preferredLanguage: 'en' },
      stores,
    );
    assert.equal(
      (await getAuthenticatedStudentPreferences(ctxA, stores)).preferredLanguage,
      'kn',
    );

    // Account deletion request marks deletion_pending in mock store only
    const del = await requestStudentAccountDeletion(ctxA, stores);
    assert.equal(del.requested, true);
    assert.equal(del.accountStatus, 'deletion_pending');
  });

  it('validates client-side profile helpers and service round-trips', async () => {
    assert.equal(getStudentInitials('Aarav Sharma'), 'AS');
    assert.equal(getStudentInitials('Aarav'), 'AA');
    assert.equal(getStudentInitials(''), 'S');
    assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), null);
    assert.equal(
      sanitizeAvatarUrl('https://cdn.example.com/a.jpg'),
      'https://cdn.example.com/a.jpg',
    );

    const bad = validateProfileForm({
      fullName: 'X',
      profileImageUrl: 'http://bad.example.com/a.png',
      preferredLanguage: 'de',
    });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.fullName);
    assert.ok(bad.errors.profileImageUrl);
    assert.ok(bad.errors.preferredLanguage);

    const updated = await profileService.updateProfile(
      {
        fullName: 'Aarav S.',
        profileImageUrl: 'https://cdn.example.com/aarav.jpg',
        preferredLanguage: 'hi',
      },
      DEMO_USER_ID,
    );
    assert.equal(updated.fullName, 'Aarav S.');
    assert.equal(updated.preferredLanguage, 'hi');

    const prefs = await profileService.getPreferences(DEMO_USER_ID);
    assert.equal(prefs.preferredLanguage, 'hi');

    await assert.rejects(
      () => profileService.updatePreferences('es', DEMO_USER_ID),
      /English, Hindi, or Kannada/,
    );
  });

  it('enforces Bearer authentication at the HTTP boundary for /api/profile endpoints', async () => {
    const stores = createMockProfileStores();
    const verifier = createMockStudentTokenVerifier({
      'valid-token-a': DEMO_USER_ID,
    });
    const server = await startTestServer({
      profileStore: stores.profileStore,
      preferencesStore: stores.preferencesStore,
      tokenVerifier: verifier,
    });

    try {
      // Unauthenticated -> 401
      const unauth = await fetch(`${server.baseUrl}/api/profile`);
      assert.equal(unauth.status, 401);

      // Invalid token -> 401
      const badToken = await fetch(`${server.baseUrl}/api/profile`, {
        headers: { Authorization: 'Bearer fake-token' },
      });
      assert.equal(badToken.status, 401);

      // Authenticated GET -> 200
      const okGet = await fetch(`${server.baseUrl}/api/profile`, {
        headers: { Authorization: 'Bearer valid-token-a' },
      });
      assert.equal(okGet.status, 200);
      const profile = (await okGet.json()) as {
        userId: string;
        role: string;
        preferredLanguage: string;
      };
      assert.equal(profile.userId, DEMO_USER_ID);
      assert.equal(profile.role, 'student');

      // Mass assignment attempt -> 400
      const massAssign = await fetch(`${server.baseUrl}/api/profile`, {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer valid-token-a',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'admin', collegeId: 'other' }),
      });
      assert.equal(massAssign.status, 400);

      // Valid preference PATCH -> 200
      const prefPatch = await fetch(`${server.baseUrl}/api/profile/preferences`, {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer valid-token-a',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ preferredLanguage: 'kn' }),
      });
      assert.equal(prefPatch.status, 200);
      const prefBody = (await prefPatch.json()) as { preferredLanguage: string };
      assert.equal(prefBody.preferredLanguage, 'kn');

      // Delete request -> 200 (mock pending state)
      const delRes = await fetch(`${server.baseUrl}/api/profile/delete-request`, {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token-a' },
      });
      assert.equal(delRes.status, 200);
      const delBody = (await delRes.json()) as { accountStatus: string };
      assert.equal(delBody.accountStatus, 'deletion_pending');
    } finally {
      await server.close();
    }
  });

  it('enforces Stage 14 scope boundaries (no live DB, extra roles, or undocumented profile fields)', () => {
    const root = process.cwd();
    const scanFiles = [
      'server/profile/types.ts',
      'server/profile/validator.ts',
      'server/profile/mockProfileRepository.ts',
      'server/profile/profileService.ts',
      'server/routes/profile.ts',
      'src/components/profile/ProfileSummaryCard.tsx',
      'src/components/profile/ProfileEditForm.tsx',
      'src/components/profile/AccountActionsCard.tsx',
      'src/pages/ProfilePage.tsx',
    ];
    const forbidden = [
      /from ['"]mongodb['"]/,
      /mongoose/,
      /@pinecone-database\/pinecone/,
      /window\.(alert|confirm|prompt)/,
    ];

    for (const rel of scanFiles) {
      const content = fs.readFileSync(path.join(root, rel), 'utf8');
      for (const pattern of forbidden) {
        assert.equal(
          pattern.test(content),
          false,
          `Forbidden pattern ${pattern} found in ${rel}`,
        );
      }
    }
  });
});
